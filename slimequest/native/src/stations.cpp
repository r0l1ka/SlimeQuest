// sq_tracking stations <interface>: the devices that are connected to the headset's hotspot right now.
// sq_tracking disconnect <interface> <hardware address>: disconnects a device; it may join again at once.
//
// Asks the access point itself (hostapd) through its control socket, started as root by the SlimeQuest app
// (hotspot/HotspotDevices.kt). The system's neighbour list isn't enough: it keeps devices that have left.
// Output, one line for each device: <hardware address> <connected for, seconds> <signal, dBm or 0>
// <open, wpa2, wpa3 or other>,
// then "end". Without "end" the access point didn't answer and the list is not complete.
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <sys/un.h>
#include <unistd.h>

#include <cstdio>
#include <cstdlib>
#include <cstring>

namespace {

constexpr const char *kFolder = "/data/vendor/wifi/hostapd";
constexpr uid_t kWifi = 1010;
/** More than any hotspot of a headset takes; also ends a list that goes round in circles. */
constexpr int kMaxStations = 64;

bool address(sockaddr_un &out, const char *folder, const char *name) {
  out = {};
  out.sun_family = AF_UNIX;
  const int n = snprintf(out.sun_path, sizeof(out.sun_path), "%s/%s/%s", kFolder, folder, name);
  return n > 0 && static_cast<size_t>(n) < sizeof(out.sun_path);
}

/** Sends [command] and reads its answer; false when there is none. */
bool ask(int fd, const char *command, char *answer, size_t size) {
  if (send(fd, command, strlen(command), 0) < 0) return false;
  while (true) {
    const ssize_t n = recv(fd, answer, size - 1, 0);
    if (n < 0) return false;
    answer[n] = '\0';
    if (answer[0] != '<') return true;  // "<3>..." is a message about something else
  }
}

/** The number after "[key]=" at the beginning of a line of [text], or 0. */
long number(const char *text, const char *key) {
  const size_t length = strlen(key);
  for (const char *line = text; line != nullptr; line = strchr(line, '\n')) {
    if (*line == '\n') ++line;
    if (strncmp(line, key, length) == 0 && line[length] == '=') return strtol(line + length + 1, nullptr, 10);
  }
  return 0;
}

/** How the device proved it knows the password (IEEE 802.11 AKM suites: 2 and 6 use WPA2, 8 uses WPA3). */
const char *security(const char *text) {
  const char *suite = strstr(text, "AKMSuiteSelector=00-0f-ac-");
  if (suite == nullptr) return "open";
  const long number = strtol(suite + strlen("AKMSuiteSelector=00-0f-ac-"), nullptr, 10);
  return number == 2 || number == 6 ? "wpa2" : number == 8 ? "wpa3" : "other";
}

int list(int fd) {
  char answer[4096], command[64];
  if (!ask(fd, "STA-FIRST", answer, sizeof(answer))) return 1;
  for (int i = 0; i < kMaxStations; ++i) {
    char mac[18];
    if (sscanf(answer, "%17[0-9a-fA-F:]", mac) != 1 || strlen(mac) != 17) break;  // no more of them
    // Without this flag the device is still joining (or has a wrong password).
    if (strstr(answer, "[AUTHORIZED]") != nullptr)
      printf("%s %ld %ld %s\n", mac, number(answer, "connected_time"), number(answer, "signal"), security(answer));
    snprintf(command, sizeof(command), "STA-NEXT %s", mac);
    if (!ask(fd, command, answer, sizeof(answer))) return 1;
  }
  puts("end");
  return 0;
}

/** True for "aa:bb:cc:dd:ee:ff". */
bool isMac(const char *text) {
  unsigned b[6];
  char rest;
  return strlen(text) == 17 && sscanf(text, "%2x:%2x:%2x:%2x:%2x:%2x%c", &b[0], &b[1], &b[2], &b[3], &b[4], &b[5], &rest) == 6;
}

int disconnect(int fd, const char *mac) {
  char text[64], answer[256];
  snprintf(text, sizeof(text), "DEAUTHENTICATE %s", mac);
  return ask(fd, text, answer, sizeof(answer)) && strncmp(answer, "OK", 2) == 0 ? 0 : 1;
}

}  // namespace

int askHotspot(bool listing, int argc, char **argv) {
  if (argc < 1 || strchr(argv[0], '/') != nullptr) return 2;
  if (!listing && (argc < 2 || !isMac(argv[1]))) return 2;
  char name[32];
  snprintf(name, sizeof(name), "slimequest-%d", getpid());
  sockaddr_un own, hostapd;
  if (!address(own, "sockets", name) || !address(hostapd, "ctrl", argv[0])) return 2;
  const int fd = socket(AF_UNIX, SOCK_DGRAM | SOCK_CLOEXEC, 0);
  if (fd < 0) return 1;
  const timeval patience{1, 0};
  setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &patience, sizeof(patience));
  int result = 1;
  if (bind(fd, reinterpret_cast<sockaddr *>(&own), sizeof(own)) == 0) {
    // hostapd isn't root: without these it couldn't send the answer.
    chown(own.sun_path, kWifi, kWifi);
    chmod(own.sun_path, 0660);
    if (connect(fd, reinterpret_cast<sockaddr *>(&hostapd), sizeof(hostapd)) == 0) result = listing ? list(fd) : disconnect(fd, argv[1]);
    if (result != 0) perror("hostapd");
    unlink(own.sun_path);
  } else {
    perror("socket");
  }
  close(fd);
  return result;
}
