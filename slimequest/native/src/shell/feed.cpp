#include "feed.h"

#include <arpa/inet.h>
#include <errno.h>
#include <inttypes.h>
#include <pthread.h>
#include <stdio.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

#include <atomic>
#include <mutex>
#include <unordered_map>

#include "align.h"
#include "log.h"

namespace sq_feed {
namespace {

constexpr uint16_t kPort = 21300;
constexpr uint8_t kHello = 0x01, kObjects = 0x12;
constexpr uint16_t kWantsObjects = 8;
constexpr size_t kHeader = 12, kObjectSize = 56, kMaxPacket = 8192;
constexpr int64_t kHelloEvery = 1000, kGoneAfter = 1000, kAskAgain = 1000;  // ms
constexpr const char *kModels = "/data/data/com.oculus.vrshell/files/slimequest/models";

struct Model {
  std::vector<uint8_t> file;  // empty: not here yet
  int64_t asked;
};

std::mutex g_lock;
std::vector<Object> g_objects;
int64_t g_received;  // when g_objects came
std::unordered_map<uint64_t, Model> g_models;
std::atomic<int64_t> g_wanted;  // when Home last drew

int64_t now_ms() {
  timespec t{};
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1000LL + t.tv_nsec / 1'000'000;
}

template <typename T>
T take(const uint8_t *&at) {
  T value;
  memcpy(&value, at, sizeof(T));
  at += sizeof(T);
  return value;
}

std::vector<uint8_t> read_model(uint64_t name) {
  char path[128];
  snprintf(path, sizeof(path), "%s/%016" PRIx64 ".glb", kModels, name);
  std::vector<uint8_t> data;
  FILE *f = fopen(path, "re");
  if (f == nullptr) return data;
  struct stat st{};
  if (fstat(fileno(f), &st) == 0 && st.st_size > 0 && st.st_size < (16 << 20)) {
    data.resize(static_cast<size_t>(st.st_size));
    if (fread(data.data(), 1, data.size(), f) != data.size()) data.clear();
  }
  fclose(f);
  return data;
}

/** Reads the model's file if it isn't here yet; tried again every second, the app may still be writing it. */
void need_model(uint64_t name, int64_t now) {
  {
    std::lock_guard lock(g_lock);
    Model &m = g_models[name];
    if (!m.file.empty() || (m.asked != 0 && now - m.asked < kAskAgain)) return;
    m.asked = now;
  }
  std::vector<uint8_t> file = read_model(name);
  if (file.empty()) return;
  std::lock_guard lock(g_lock);
  g_models[name].file = std::move(file);
}

/** The matrix of a place: p, turned by q and sized by s. False when the numbers make no sense. */
bool to_matrix(const float p[3], const float q[4], const float s[3], float m[16]) {
  const float n = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
  // Written so that NaN fails as well.
  for (int i = 0; i < 3; i++)
    if (!(p[i] > -100 && p[i] < 100) || !(s[i] > 0.0001f && s[i] < 100)) return false;
  if (!(n > 0.5f && n < 2)) return false;
  const float k = 2 / n, x = q[0], y = q[1], z = q[2], w = q[3];
  const float r[16] = {
      s[0] * (1 - k * (y * y + z * z)), s[0] * k * (x * y + z * w), s[0] * k * (x * z - y * w), 0,
      s[1] * k * (x * y - z * w), s[1] * (1 - k * (x * x + z * z)), s[1] * k * (y * z + x * w), 0,
      s[2] * k * (x * z + y * w), s[2] * k * (y * z - x * w), s[2] * (1 - k * (x * x + y * y)), 0,
      p[0], p[1], p[2], 1,
  };
  memcpy(m, r, sizeof(r));
  return true;
}

void objects_came(const uint8_t *at, size_t size) {
  if (size < 40) return;
  const int64_t head_time = take<int64_t>(at);
  XrPosef head;
  head.position = take<XrVector3f>(at);
  head.orientation = take<XrQuaternionf>(at);
  sq_align::app_head(head_time, head);
  const size_t count = take<uint16_t>(at);
  at += 2;
  if (size < 40 + count * kObjectSize) return;
  const int64_t now = now_ms();
  std::vector<Object> objects;
  objects.reserve(count);
  for (size_t i = 0; i < count; i++) {
    Object o{};
    float p[3], q[4], s[3];
    o.id = take<int32_t>(at);
    o.model = take<uint64_t>(at);
    for (float &v : p) v = take<float>(at);
    for (float &v : q) v = take<float>(at);
    for (float &v : s) v = take<float>(at);
    o.battery = take<float>(at);
    if (to_matrix(p, q, s, o.world)) objects.push_back(o);
  }
  for (const Object &o : objects) need_model(o.model, now);
  std::lock_guard lock(g_lock);
  g_objects.swap(objects);
  g_received = now;
}

void say_hello(int s) {
  static uint32_t seq = 0;
  static constexpr char kName[] = "home", kApp[] = "com.oculus.vrshell";
  uint8_t b[64] = {'S', 'Q', 'F', '1', kHello};
  size_t n = 8;
  auto put = [&](const void *data, size_t size) {
    memcpy(b + n, data, size);
    n += size;
  };
  const uint16_t proto = 1, caps = kWantsObjects;
  const uint32_t pid = static_cast<uint32_t>(getpid());
  const uint8_t name = sizeof(kName) - 1, app = sizeof(kApp) - 1;
  seq++;
  put(&seq, 4);
  put(&proto, 2);
  put(&caps, 2);
  put(&pid, 4);
  put(&name, 1);
  put(kName, name);
  put(&app, 1);
  put(kApp, app);
  send(s, b, n, MSG_NOSIGNAL);  // fails while the app isn't running
}

void *run(void *) {
  const int s = socket(AF_INET, SOCK_DGRAM | SOCK_CLOEXEC, 0);
  sockaddr_in app{};
  app.sin_family = AF_INET;
  app.sin_port = htons(kPort);
  app.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  const timeval wait{0, 100'000};
  if (s < 0 || setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &wait, sizeof(wait)) != 0 ||
      connect(s, reinterpret_cast<sockaddr *>(&app), sizeof(app)) != 0) {
    LOGE("can't listen to the SlimeQuest app");
    return nullptr;
  }
  static uint8_t packet[kMaxPacket];
  int64_t hello = 0;
  for (;;) {
    // While Home doesn't draw (a VR app without the menu), it isn't asked for: the app then stops sending.
    if (const int64_t now = now_ms(); now - g_wanted < kHelloEvery && now - hello >= kHelloEvery) {
      hello = now;
      say_hello(s);
    }
    const ssize_t n = recv(s, packet, sizeof(packet), 0);
    if (n < 0) {
      // No app on the other end is told at once, not after the wait.
      if (errno != EAGAIN && errno != EINTR) usleep(100'000);
      continue;
    }
    if (n < static_cast<ssize_t>(kHeader) || memcmp(packet, "SQF1", 4) != 0) continue;
    if (packet[4] == kObjects) objects_came(packet + kHeader, static_cast<size_t>(n) - kHeader);
  }
}

}  // namespace

void start() {
  pthread_t thread;
  if (pthread_create(&thread, nullptr, run, nullptr) != 0) return;
  pthread_detach(thread);
}

void get(std::vector<Object> &out) {
  out.clear();
  const int64_t now = now_ms();
  g_wanted = now;
  std::lock_guard lock(g_lock);
  if (now - g_received > kGoneAfter) return;
  for (const Object &o : g_objects)
    if (auto m = g_models.find(o.model); m != g_models.end() && !m->second.file.empty()) out.push_back(o);
}

size_t model(uint64_t name, uint8_t *out, size_t room) {
  std::lock_guard lock(g_lock);
  const auto m = g_models.find(name);
  if (m == g_models.end()) return 0;
  const std::vector<uint8_t> &file = m->second.file;
  if (out != nullptr && room >= file.size()) memcpy(out, file.data(), file.size());
  return file.size();
}

}  // namespace sq_feed
