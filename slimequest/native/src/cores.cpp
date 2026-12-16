// sq_tracking cores <pid> <thread name>...: keeps threads of a process on the cores of the app in front.
//
// The system moves every thread of an app to the cores of the background apps (cpuset "foreground" or
// "background") when another app comes to the front, and does so again at every change there. This program,
// started as root by the SlimeQuest app (root/TrackingCores.kt), looks at the named threads 20 times a
// second and writes those that were moved away back to cpuset "top-app". Names are beginnings of thread
// names. Output, one line each: how many moves were needed, once a minute and only if there were any.
// It ends when the process is gone or when whoever started it closes its standard input.
#include <dirent.h>
#include <fcntl.h>
#include <poll.h>
#include <unistd.h>

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>

namespace {

constexpr const char *kTasks = "/dev/cpuset/top-app/tasks";
constexpr const char *kGroup = "/top-app";
constexpr int kCheckMs = 50;
/** New threads are rare, so the whole list is read only every so many checks. */
constexpr int kListEvery = 40;
constexpr int kReportSeconds = 60;
constexpr int kMaxThreads = 32;

/** Reads a small file without the newline at its end; false when it can't be read. */
bool readText(const char *path, char *out, size_t size) {
  const int fd = open(path, O_RDONLY | O_CLOEXEC);
  if (fd < 0) return false;
  const ssize_t n = read(fd, out, size - 1);
  close(fd);
  if (n < 0) return false;
  out[n] = '\0';
  out[strcspn(out, "\n")] = '\0';
  return true;
}

/** The threads of [pid] whose names start with one of [names]; -1 when the process is gone. */
int listThreads(int pid, char **names, int nameCount, int (&tids)[kMaxThreads]) {
  char path[96];
  snprintf(path, sizeof(path), "/proc/%d/task", pid);
  DIR *dir = opendir(path);
  if (dir == nullptr) return -1;
  int count = 0;
  while (dirent *entry = readdir(dir)) {
    const int tid = atoi(entry->d_name);
    if (tid <= 0 || count == kMaxThreads) continue;
    char name[32];
    snprintf(path, sizeof(path), "/proc/%d/task/%d/comm", pid, tid);
    if (!readText(path, name, sizeof(name))) continue;
    for (int i = 0; i < nameCount; ++i) {
      if (strncmp(name, names[i], strlen(names[i])) != 0) continue;
      tids[count++] = tid;
      break;
    }
  }
  closedir(dir);
  return count;
}

}  // namespace

int keepCores(int argc, char **argv) {
  const int pid = argc > 0 ? atoi(argv[0]) : 0;
  if (pid <= 0 || argc < 2) return 2;
  const int tasks = open(kTasks, O_WRONLY | O_CLOEXEC);
  if (tasks < 0) {
    printf("no %s\n", kTasks);
    return 1;
  }
  int tids[kMaxThreads];
  int count = 0, checks = 0, moved = 0, failed = 0;
  time_t lastReport = time(nullptr);
  while (true) {
    if (checks++ % kListEvery == 0) {
      count = listThreads(pid, argv + 1, argc - 1, tids);
      if (count < 0) return 0;
    }
    for (int i = 0; i < count; ++i) {
      char path[96], group[128];
      snprintf(path, sizeof(path), "/proc/%d/task/%d/cpuset", pid, tids[i]);
      if (!readText(path, group, sizeof(group)) || strcmp(group, kGroup) == 0) continue;
      char text[16];
      const int n = snprintf(text, sizeof(text), "%d", tids[i]);
      if (write(tasks, text, n) == n) ++moved;
      else ++failed;
    }
    const time_t now = time(nullptr);
    if (now - lastReport >= kReportSeconds) {
      if (moved + failed > 0) printf("%d thread moves in %d s, %d failed\n", moved, static_cast<int>(now - lastReport), failed);
      if (fflush(stdout) != 0) return 0;
      moved = failed = 0;
      lastReport = now;
    }
    // Also the pause between two checks: standard input only ever ends.
    pollfd in{STDIN_FILENO, POLLIN, 0};
    if (poll(&in, 1, kCheckMs) > 0) {
      char rest[64];
      if (read(STDIN_FILENO, rest, sizeof(rest)) <= 0) return 0;
    }
  }
}
