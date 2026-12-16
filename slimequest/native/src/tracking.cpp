// sq_tracking: poses of the headset and the controllers for SlimeQuest, read from the system tracking.
//
// trackingservice (/odm/bin/trackingservice) publishes poses in shared memory regions that Home,
// surfaceflinger, audioserver and others map: TS_HEAD_TRACKER_DEFAULT for the headset,
// TS_CONTROLLER_TRACKING_LEFT / _RIGHT for the controllers. This program, started as root by the
// SlimeQuest app, finds those regions in trackingservice's memory map and reads them with pread() on
// /proc/<pid>/mem. It only ever reads: nothing in the tracking service is changed.
//
// Layout (Quest Pro, Horizon OS v2.7; checked against trackinginterface_cli).
// Every region has a write counter at 0x10, a copy of it at 0x14 (they differ while a write is going
// on; then the region is read again) and two slots from 0x18; the newest is slot (counter & 1).
//                    slot size  status          rotation (x,y,z,w)  position (x,y,z m)  time (ns)
//   head               0xA0     +0x04 bits           +0x10               +0x20             +0x60
//   controller         0x78     +0x04 bits           +0x08               +0x18             +0x58
// Status bits: 1 orientation tracked, 2 position tracked, 4 orientation valid, 8 position valid,
// 0x80 connected. Regions can be made anew at other addresses (seen when the system switches between
// controllers and hand tracking), so they are looked up again twice a second. Coordinates: +Y up,
// -Z forward, metres, origin where tracking started. Time: CLOCK_MONOTONIC. Every sample
// is checked (unit quaternion, sane position, time close to now). If the head stops matching the layout (a system update), the program says so and exits
// instead of sending wrong poses; another device that never matches is left out.
//
// The play area (the boundary the user set up, OpenXR's STAGE space) comes from the boundary service:
// every few seconds a second thread runs `dumpsys activity service com.oculus.vrguardianservice
// GuardianVirtualSpaceMgr` and takes "runtime_stage_space" (pose of the play area in the tracking
// coordinates above: its centre on the floor and its rotation) and the size from "requested_stage_space".
//
// Output on stdout, one line each, flushed at once
// (<dev>: H head, L / R left / right controller):
//   I <text>                                        information
//   P <dev> <t_ns> <status> <qx> <qy> <qz> <qw> <px> <py> <pz>   a new sample (at most <rate>/s per device)
//   S <dev> <seconds>                               no new sample for this long (off the face, put down, asleep)
//   Z <qx> <qy> <qz> <qw> <px> <py> <pz> <width> <depth>   the play area (when it changes, and every 30 s)
//   Z -                                             the play area can't be read
//   E <code> <text>                                 error; codes: layout (exit 3 for the head), notfound
// The program ends when the app reading stdout goes away (SIGPIPE, a failed write, or being left
// without a parent) and on SIGTERM, even if whoever started it told it to ignore signals.
//
// `sq_tracking dump <region name> [bytes]` writes the start of a region to stdout instead (for working
// out layouts by hand).
//
// `sq_tracking cores <pid> <thread name>...` and `sq_tracking stations|disconnect <interface>` are other small tools in the
// same file: see cores.cpp and stations.cpp.
#include <dirent.h>
#include <fcntl.h>
#include <pthread.h>
#include <signal.h>
#include <unistd.h>

#include <cerrno>
#include <cinttypes>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <initializer_list>

namespace {

struct Layout {
  char tag;
  const char *region;
  size_t slotSize;
  size_t status;
  size_t rotation;
  size_t position;
  size_t time;
};

constexpr size_t kCounter = 0x10;
/** A copy of the counter; differs from it while a write is going on. */
constexpr size_t kCounterCopy = 0x14;
constexpr size_t kSlot0 = 0x18;
/** Bytes read at once: the counters and both slots of the largest layout (the head's). */
constexpr size_t kMaxRead = kSlot0 + 2 * 0xA0;

constexpr Layout kHead{'H', "TS_HEAD_TRACKER_DEFAULT", 0xA0, 0x04, 0x10, 0x20, 0x60};
constexpr Layout kLeft{'L', "TS_CONTROLLER_TRACKING_LEFT", 0x78, 0x04, 0x08, 0x18, 0x58};
constexpr Layout kRight{'R', "TS_CONTROLLER_TRACKING_RIGHT", 0x78, 0x04, 0x08, 0x18, 0x58};
constexpr const Layout *kDevices[] = {&kHead, &kLeft, &kRight};
constexpr int kDeviceCount = 3;

/** This many bad samples in a row while the counter moves mean the layout is not the known one. */
constexpr int kMaxBadSamples = 200;
/**
 * How often the regions are looked up again. Regions can move, and a freed address can be reused by
 * another region (seen: one region at another's old address), so not too seldom.
 */
constexpr int64_t kRescanNs = 500'000'000LL;

size_t regionSize(const Layout &l) { return kSlot0 + 2 * l.slotSize; }

int64_t nowNs(clockid_t clock) {
  timespec ts{};
  clock_gettime(clock, &ts);
  return static_cast<int64_t>(ts.tv_sec) * 1000000000LL + ts.tv_nsec;
}

template <class T>
T load(const uint8_t *data, size_t offset) {
  T value;
  memcpy(&value, data + offset, sizeof(T));
  return value;
}

/** The pid of /odm/bin/trackingservice, or -1. */
int findTrackingService() {
  DIR *proc = opendir("/proc");
  if (proc == nullptr) return -1;
  int found = -1;
  while (dirent *entry = readdir(proc)) {
    char *end = nullptr;
    const long pid = strtol(entry->d_name, &end, 10);
    if (end == entry->d_name || *end != '\0') continue;
    char path[64];
    snprintf(path, sizeof(path), "/proc/%ld/cmdline", pid);
    const int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0) continue;
    char cmdline[256] = {};
    const ssize_t n = read(fd, cmdline, sizeof(cmdline) - 1);
    close(fd);
    if (n <= 0) continue;
    // argv[0] is the full path; compare its last part exactly (not trackingservice_ctl and the like).
    const char *base = strrchr(cmdline, '/');
    base = base != nullptr ? base + 1 : cmdline;
    if (strcmp(base, "trackingservice") == 0) {
      found = static_cast<int>(pid);
      break;
    }
  }
  closedir(proc);
  return found;
}

/** True when the maps line names exactly this region (not a longer name that starts the same way). */
bool isRegion(const char *line, const char *region) {
  const char *name = strstr(line, "/dev/ashmem/");
  if (name == nullptr) return false;
  name += strlen("/dev/ashmem/");
  const size_t len = strlen(region);
  return strncmp(name, region, len) == 0 && (name[len] == ' ' || name[len] == '\n' || name[len] == '\0');
}

/** Start addresses of the regions of [kDevices] in [pid]'s memory (0 when missing). False if maps can't be read. */
bool findRegions(int pid, uint64_t (&out)[kDeviceCount]) {
  for (auto &a : out) a = 0;
  char path[64];
  snprintf(path, sizeof(path), "/proc/%d/maps", pid);
  FILE *maps = fopen(path, "re");
  if (maps == nullptr) return false;
  char line[512];
  while (fgets(line, sizeof(line), maps) != nullptr) {
    if (strstr(line, "/dev/ashmem/TS_") == nullptr) continue;
    for (int i = 0; i < kDeviceCount; ++i) {
      if (out[i] != 0 || !isRegion(line, kDevices[i]->region)) continue;
      uint64_t lo = 0, hi = 0;
      if (sscanf(line, "%" SCNx64 "-%" SCNx64, &lo, &hi) == 2 && hi - lo >= regionSize(*kDevices[i])) out[i] = lo;
    }
  }
  fclose(maps);
  return true;
}

struct Sample {
  uint32_t counter;
  uint32_t status;
  float rotation[4];
  float position[3];
  int64_t timeNs;
};

enum class ReadResult { kOk, kBusy, kBad, kGone };

bool readAt(int memFd, uint64_t address, void *out, size_t size) {
  return pread64(memFd, out, size, static_cast<off64_t>(address)) == static_cast<ssize_t>(size);
}

ReadResult readSample(int memFd, uint64_t address, const Layout &l, Sample &out) {
  // One read of the counters and both slots: the writer fills the other slot, then moves the counter.
  uint8_t data[kMaxRead];
  const size_t size = regionSize(l);
  for (int attempt = 0; attempt < 4; ++attempt) {
    if (!readAt(memFd, address, data, size)) return ReadResult::kGone;
    const uint32_t counter = load<uint32_t>(data, kCounter);
    if (counter != load<uint32_t>(data, kCounterCopy)) continue;  // written meanwhile
    const size_t slot = kSlot0 + l.slotSize * (counter & 1);
    out.counter = counter;
    out.status = load<uint32_t>(data, slot + l.status);
    for (int i = 0; i < 4; ++i) out.rotation[i] = load<float>(data, slot + l.rotation + 4 * i);
    for (int i = 0; i < 3; ++i) out.position[i] = load<float>(data, slot + l.position + 4 * i);
    out.timeNs = load<int64_t>(data, slot + l.time);

    float norm = 0;
    for (float q : out.rotation) norm += q * q;
    bool good = std::isfinite(norm) && std::fabs(norm - 1.0f) < 0.02f;
    for (float p : out.position) good = good && std::isfinite(p) && std::fabs(p) < 1000.0f;
    // The sample time is CLOCK_MONOTONIC; allow BOOTTIME too, and some delay.
    const int64_t mono = nowNs(CLOCK_MONOTONIC);
    const int64_t boot = nowNs(CLOCK_BOOTTIME);
    const auto near = [&](int64_t now) { return std::llabs(now - out.timeNs) < 10'000'000'000LL; };
    good = good && (near(mono) || near(boot));
    return good ? ReadResult::kOk : ReadResult::kBad;
  }
  return ReadResult::kBusy;
}

void sleepNs(int64_t ns) {
  timespec ts{static_cast<time_t>(ns / 1000000000LL), static_cast<long>(ns % 1000000000LL)};
  nanosleep(&ts, nullptr);
}

/**
 * Root shells can hand their children "ignore SIGTERM / SIGHUP / SIGINT" (seen on the headset), which
 * would leave this program running after the app stopped it. Put the defaults back.
 */
void restoreSignals() {
  for (int sig : {SIGTERM, SIGHUP, SIGINT, SIGPIPE}) signal(sig, SIG_DFL);
  sigset_t none;
  sigemptyset(&none);
  sigprocmask(SIG_SETMASK, &none, nullptr);
}

/** Ends the program when nobody reads its output any more (even with SIGPIPE ignored). */
void checkOutput() {
  if (ferror(stdout) || fflush(stdout) != 0 || getppid() == 1) _exit(0);
}

// ---- Play area ---------------------------------------------------------------------------------

constexpr const char *kZoneCommand =
    "dumpsys activity service com.oculus.vrguardianservice GuardianVirtualSpaceMgr 2>/dev/null";
constexpr int kZonePollSeconds = 3;
constexpr int kZoneRepeatSeconds = 30;

/** Reads [count] numbers of the JSON array that follows the key [key] at or after [from]; null if not found. */
const char *readNumbers(const char *from, const char *key, double *out, int count) {
  const char *p = strstr(from, key);
  if (p == nullptr) return nullptr;
  p = strchr(p, '[');
  if (p == nullptr) return nullptr;
  ++p;
  for (int i = 0; i < count; ++i) {
    while (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t' || *p == ',') ++p;
    char *end = nullptr;
    out[i] = strtod(p, &end);
    if (end == p) return nullptr;
    p = end;
  }
  return p;
}

struct Zone {
  double rotation[4];
  double position[3];
  double size[2];
};

bool readZone(Zone &zone) {
  FILE *pipe = popen(kZoneCommand, "re");
  if (pipe == nullptr) return false;
  static char text[64 * 1024];
  size_t length = fread(text, 1, sizeof(text) - 1, pipe);
  pclose(pipe);
  text[length] = '\0';
  const char *requested = strstr(text, "\"requested_stage_space\"");
  const char *runtime = strstr(text, "\"runtime_stage_space\"");
  if (runtime == nullptr) return false;
  // The size is only in the requested play area; the runtime one is what OpenXR apps use.
  zone.size[0] = zone.size[1] = 0;
  if (requested != nullptr && requested < runtime) {
    double size[2];
    const char *sizeKey = strstr(requested, "\"Size\"");
    if (sizeKey != nullptr && sizeKey < runtime && readNumbers(sizeKey, "\"Size\"", size, 2) != nullptr) {
      zone.size[0] = size[0];
      zone.size[1] = size[1];
    }
  }
  if (readNumbers(runtime, "\"Rotation\"", zone.rotation, 4) == nullptr) return false;
  if (readNumbers(runtime, "\"Translation\"", zone.position, 3) == nullptr) return false;
  double norm = 0;
  for (double q : zone.rotation) norm += q * q;
  return std::fabs(norm - 1.0) < 0.02;
}

void *zoneThread(void *) {
  Zone last{};
  bool haveLast = false;
  bool reportedMissing = false;
  time_t lastPrint = 0;
  while (true) {
    Zone zone{};
    if (readZone(zone)) {
      bool changed = !haveLast;
      for (int i = 0; i < 4 && !changed; ++i) changed = std::fabs(zone.rotation[i] - last.rotation[i]) > 1e-4;
      for (int i = 0; i < 3 && !changed; ++i) changed = std::fabs(zone.position[i] - last.position[i]) > 1e-4;
      for (int i = 0; i < 2 && !changed; ++i) changed = std::fabs(zone.size[i] - last.size[i]) > 1e-3;
      const time_t now = time(nullptr);
      if (changed || now - lastPrint >= kZoneRepeatSeconds) {
        printf("Z %.6f %.6f %.6f %.6f %.5f %.5f %.5f %.4f %.4f\n", zone.rotation[0], zone.rotation[1], zone.rotation[2],
               zone.rotation[3], zone.position[0], zone.position[1], zone.position[2], zone.size[0], zone.size[1]);
        lastPrint = now;
      }
      last = zone;
      haveLast = true;
      reportedMissing = false;
    } else if (!reportedMissing) {
      printf("Z -\n");
      reportedMissing = true;
      haveLast = false;
    }
    sleep(kZonePollSeconds);
  }
  return nullptr;
}

// ---- Poses -------------------------------------------------------------------------------------

struct DeviceState {
  uint64_t address = 0;
  bool enabled = true;
  bool everGood = false;
  uint32_t lastCounter = 0;
  int64_t lastChangeNs = 0;
  int64_t lastEmitNs = 0;
  int64_t lastStaleReportNs = 0;
  int badInRow = 0;
};

/**
 * `sq_tracking dump <region name> [bytes]`: writes the start of a named shared memory region of
 * trackingservice to stdout, looked up at that moment. Only for working out layouts by hand.
 */
int dumpRegion(const char *name, size_t size) {
  const int pid = findTrackingService();
  if (pid <= 0) return 1;
  char path[64];
  snprintf(path, sizeof(path), "/proc/%d/maps", pid);
  FILE *maps = fopen(path, "re");
  if (maps == nullptr) return 1;
  char line[512];
  uint64_t address = 0, end = 0;
  while (fgets(line, sizeof(line), maps) != nullptr) {
    if (!isRegion(line, name)) continue;
    if (sscanf(line, "%" SCNx64 "-%" SCNx64, &address, &end) == 2) break;
    address = 0;
  }
  fclose(maps);
  if (address == 0) return 2;
  if (size > end - address) size = end - address;
  snprintf(path, sizeof(path), "/proc/%d/mem", pid);
  const int fd = open(path, O_RDONLY | O_CLOEXEC);
  if (fd < 0) return 1;
  static uint8_t data[1 << 16];
  if (size > sizeof(data)) size = sizeof(data);
  const ssize_t n = pread64(fd, data, size, static_cast<off64_t>(address));
  close(fd);
  if (n <= 0) return 1;
  fwrite(data, 1, static_cast<size_t>(n), stdout);
  return 0;
}

void printPose(const Layout &l, const Sample &s) {
  printf("P %c %" PRId64 " %u %.6f %.6f %.6f %.6f %.5f %.5f %.5f\n", l.tag, s.timeNs, s.status, s.rotation[0],
         s.rotation[1], s.rotation[2], s.rotation[3], s.position[0], s.position[1], s.position[2]);
}

}  // namespace

/** cores.cpp */
int keepCores(int argc, char **argv);
/** stations.cpp */
int askHotspot(bool listing, int argc, char **argv);

int main(int argc, char **argv) {
  restoreSignals();
  if (argc >= 2 && strcmp(argv[1], "cores") == 0) return keepCores(argc - 2, argv + 2);
  if (argc >= 2 && strcmp(argv[1], "stations") == 0) return askHotspot(true, argc - 2, argv + 2);
  if (argc >= 2 && strcmp(argv[1], "disconnect") == 0) return askHotspot(false, argc - 2, argv + 2);
  if (argc >= 3 && strcmp(argv[1], "dump") == 0) {
    return dumpRegion(argv[2], argc >= 4 ? static_cast<size_t>(strtoul(argv[3], nullptr, 0)) : 0x2000);
  }
  setvbuf(stdout, nullptr, _IOLBF, 0);
  int rate = argc > 1 ? atoi(argv[1]) : 200;
  if (rate < 10 || rate > 1000) rate = 200;
  const int64_t periodNs = 1000000000LL / rate;
  printf("I sq_tracking 5, %d Hz\n", rate);
  pthread_t zone;
  if (pthread_create(&zone, nullptr, zoneThread, nullptr) == 0) pthread_detach(zone);

  bool reportedMissing = false;
  while (true) {
    const int pid = findTrackingService();
    uint64_t addresses[kDeviceCount] = {};
    if (pid > 0) findRegions(pid, addresses);
    int memFd = -1;
    if (addresses[0] != 0) {
      char path[64];
      snprintf(path, sizeof(path), "/proc/%d/mem", pid);
      memFd = open(path, O_RDONLY | O_CLOEXEC);
    }
    if (memFd < 0) {
      if (!reportedMissing) {
        printf("E notfound trackingservice=%d head=%s errno=%d\n", pid, addresses[0] != 0 ? "yes" : "no", errno);
        reportedMissing = true;
      }
      checkOutput();
      sleepNs(1000000000LL);
      continue;
    }
    reportedMissing = false;
    printf("I reading trackingservice pid %d: head yes, controllers %s/%s\n", pid, addresses[1] != 0 ? "yes" : "no",
           addresses[2] != 0 ? "yes" : "no");

    DeviceState devices[kDeviceCount];
    int64_t lastScanNs = nowNs(CLOCK_MONOTONIC);
    for (int i = 0; i < kDeviceCount; ++i) {
      devices[i].address = addresses[i];
      devices[i].lastChangeNs = lastScanNs;
    }
    bool gone = false;
    while (!gone) {
      const int64_t loopStart = nowNs(CLOCK_MONOTONIC);
      // Regions can move: look them up again.
      if (loopStart - lastScanNs >= kRescanNs) {
        lastScanNs = loopStart;
        uint64_t now[kDeviceCount];
        if (!findRegions(pid, now) || now[0] == 0) {
          printf("I trackingservice went away\n");
          break;
        }
        for (int i = 0; i < kDeviceCount; ++i) {
          if (now[i] == devices[i].address) continue;
          devices[i].address = now[i];
          devices[i].lastCounter = 0;
        }
      }
      for (int i = 0; i < kDeviceCount; ++i) {
        DeviceState &d = devices[i];
        const Layout &l = *kDevices[i];
        if (!d.enabled) continue;
        Sample s{};
        const ReadResult r = d.address != 0 ? readSample(memFd, d.address, l, s) : ReadResult::kGone;
        if (r == ReadResult::kGone) {
          if (i == 0) {
            printf("I trackingservice went away\n");
            gone = true;
            break;
          }
          d.address = 0;  // unmapped; the next lookup finds it again
        }
        if (r == ReadResult::kGone) continue;
        if (r == ReadResult::kBusy || s.counter == d.lastCounter) continue;
        d.lastCounter = s.counter;
        d.lastChangeNs = loopStart;
        if (r == ReadResult::kOk) {
          d.badInRow = 0;
          d.everGood = true;
          if (loopStart - d.lastEmitNs >= periodNs - periodNs / 10) {
            d.lastEmitNs = loopStart;
            printPose(l, s);
          }
        } else if (++d.badInRow >= kMaxBadSamples && !d.everGood) {
          printf("E layout %c: the pose memory does not look as expected (unknown system version)\n", l.tag);
          if (i == 0) {
            close(memFd);
            return 3;
          }
          d.enabled = false;
        }
      }
      if (gone) break;
      for (int i = 0; i < kDeviceCount; ++i) {
        DeviceState &d = devices[i];
        const int64_t idle = loopStart - d.lastChangeNs;
        if (d.enabled && idle > 500000000LL && loopStart - d.lastStaleReportNs > 1000000000LL) {
          printf("S %c %.1f\n", kDevices[i]->tag, idle / 1e9);
          d.lastStaleReportNs = loopStart;
        }
      }
      checkOutput();
      const int64_t spent = nowNs(CLOCK_MONOTONIC) - loopStart;
      // Poll a little faster than the output rate so each device's new samples are caught in time.
      const int64_t pollNs = periodNs / 2;
      if (spent < pollNs) sleepNs(pollNs - spent);
    }
    close(memFd);
    sleepNs(500000000LL);
  }
}
