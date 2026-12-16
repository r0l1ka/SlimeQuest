// Keeps Home usable when libsq_shell.so makes it crash: counts the starts of Home that didn't last.
//
// The counts are in a file in Home's own data folder: "<build> <loads> <sessions>", where build is the
// time of libsq_shell.so (a new one starts from zero):
//   loads    = the library was loaded (may_start());
//   sessions = Home got as far as OpenXR, where our own code starts to matter (session_started()).
// Both go back to zero when Home has run for a while or ends by itself with exit() (survived()).
//
// Home is started up to five times in a row while the headset boots (seen on Quest Pro, v2.7, also without
// SlimeQuest): mostly it ends by itself, but the system and the root's soft reboot kill it too. Up to three
// sessions were cut off like that in one boot without any crash, so the limits are well above it.
#pragma once

#include <stdio.h>

namespace sq_guard {

constexpr const char *kFile = "/data/data/com.oculus.vrshell/files/slimequest-guard";
constexpr int kMaxLoads = 12;
constexpr int kMaxSessions = 7;

struct Counts {
  long long build = 0;
  int loads = 0;
  int sessions = 0;
};

inline void write(const Counts &c) {
  FILE *f = fopen(kFile, "we");
  if (f == nullptr) return;
  fprintf(f, "%lld %d %d\n", c.build, c.loads, c.sessions);
  fclose(f);
}

inline Counts read() {
  Counts c;
  FILE *f = fopen(kFile, "re");
  if (f == nullptr) return c;
  if (fscanf(f, "%lld %d %d", &c.build, &c.loads, &c.sessions) != 3) c = Counts{};
  fclose(f);
  return c;
}

/** Before libsq_shell.so of [build] is loaded: false when it failed too often. Counts this load. */
inline bool may_start(long long build) {
  Counts c = read();
  if (c.build != build) c = Counts{build, 0, 0};
  if (c.loads >= kMaxLoads || c.sessions >= kMaxSessions) return false;
  c.loads++;
  write(c);
  return true;
}

/** Home makes its OpenXR session: from here on a crash may be ours. */
inline void session_started() {
  Counts c = read();
  c.sessions++;
  write(c);
}

/** Home has run long enough with the library: this start was fine. */
inline void survived() {
  Counts c = read();
  c.loads = c.sessions = 0;
  write(c);
}

}  // namespace sq_guard
