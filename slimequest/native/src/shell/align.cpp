#include "align.h"

#include <math.h>
#include <string.h>

#include <mutex>

#include "log.h"

namespace sq_align {
namespace {

struct Head {
  XrTime time;
  XrVector3f position;
  XrQuaternionf turn;
};

/** From the app's play area to Home's: around the vertical, then moved. */
struct Way {
  float yaw;
  XrVector3f move;
};

constexpr int kHeads = 64;  // most of a second
constexpr XrTime kFarthest = 40'000'000;  // ns between two of Home's frames, with a missed one
/** Off by more than this it is another way (Home or the user centred the view again), not noise. */
constexpr float kOtherMove = 0.04f, kOtherYaw = 0.05f;
constexpr int kSure = 12;  // that many times in a row, about 0.1 s
constexpr float kFollow = 0.03f;

std::mutex g_lock;
Head g_heads[kHeads];  // Home's, a ring
int g_next;
Way g_way;
bool g_known;
int g_off;

XrQuaternionf mul(const XrQuaternionf &a, const XrQuaternionf &b) {
  return {a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
          a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z};
}

/** Home's head at [time], between the two frames around it. */
bool home_head(XrTime time, Head *out) {
  const Head *before = nullptr, *after = nullptr;
  for (const Head &h : g_heads) {
    if (h.time == 0) continue;
    if (h.time <= time && (before == nullptr || h.time > before->time)) before = &h;
    if (h.time > time && (after == nullptr || h.time < after->time)) after = &h;
  }
  if (before == nullptr || after == nullptr || after->time - before->time > kFarthest) return false;
  const float t = static_cast<float>(time - before->time) / static_cast<float>(after->time - before->time);
  auto mix = [t](float a, float b) { return a + (b - a) * t; };
  const XrQuaternionf &a = before->turn;
  XrQuaternionf b = after->turn;
  if (a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0) b = {-b.x, -b.y, -b.z, -b.w};
  out->position = {mix(before->position.x, after->position.x), mix(before->position.y, after->position.y),
                   mix(before->position.z, after->position.z)};
  out->turn = {mix(a.x, b.x), mix(a.y, b.y), mix(a.z, b.z), mix(a.w, b.w)};
  return true;
}

XrVector3f moved(const Way &way, const XrVector3f &p) {
  const float s = sinf(way.yaw), c = cosf(way.yaw);
  return {c * p.x + s * p.z + way.move.x, p.y + way.move.y, c * p.z - s * p.x + way.move.z};
}

}  // namespace

void home_frame(XrTime time, const XrPosef &left, const XrPosef &right) {
  const XrVector3f &a = left.position, &b = right.position;
  std::lock_guard lock(g_lock);
  g_heads[g_next] = {time, {(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2}, left.orientation};
  g_next = (g_next + 1) % kHeads;
}

void app_head(XrTime time, const XrPosef &head) {
  std::lock_guard lock(g_lock);
  Head home;
  if (!home_head(time, &home)) return;
  const XrQuaternionf &q = head.orientation;
  const XrQuaternionf apart = mul(home.turn, {-q.x, -q.y, -q.z, q.w});
  if (!(fabsf(apart.y) + fabsf(apart.w) > 0.1f)) return;
  Way way{2 * atan2f(apart.y, apart.w), {}};
  const XrVector3f at = moved(way, head.position);
  way.move = {home.position.x - at.x, home.position.y - at.y, home.position.z - at.z};

  // How far the known way is off, where the head is: far from the middle a small turn moves a lot.
  const XrVector3f known = moved(g_way, head.position);
  const float off = hypotf(hypotf(home.position.x - known.x, home.position.y - known.y), home.position.z - known.z);
  const float turned = remainderf(way.yaw - g_way.yaw, 2 * static_cast<float>(M_PI));
  if (g_known && off < kOtherMove && fabsf(turned) < kOtherYaw) {
    g_off = 0;
    // The move is made to fit the head again after the turn changed.
    g_way.yaw += turned * kFollow;
    const XrVector3f p = moved(g_way, head.position);
    g_way.move.x += (home.position.x - p.x) * kFollow + (known.x - p.x) * (1 - kFollow);
    g_way.move.y += (home.position.y - p.y) * kFollow;
    g_way.move.z += (home.position.z - p.z) * kFollow + (known.z - p.z) * (1 - kFollow);
    return;
  }
  if (g_known && ++g_off < kSure) return;
  g_way = way;
  g_known = true;
  g_off = 0;
}

bool to_home(float world[16]) {
  Way way;
  {
    std::lock_guard lock(g_lock);
    if (!g_known) return false;
    way = g_way;
  }
  const float s = sinf(way.yaw), c = cosf(way.yaw);
  for (int i = 0; i < 4; i++) {
    float *v = world + i * 4;
    const float x = v[0], z = v[2];
    v[0] = c * x + s * z;
    v[2] = c * z - s * x;
  }
  world[12] += way.move.x;
  world[13] += way.move.y;
  world[14] += way.move.z;
  return true;
}

}  // namespace sq_align
