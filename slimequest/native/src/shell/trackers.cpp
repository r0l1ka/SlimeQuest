// How Home shows controllers (seen in libshell.so of Horizon OS v2.7):
//
// ControllerRenderingSystem has one function that gets a list of controllers (id, left or right, where it
// is, buttons, battery) every frame. For a new id it loads the model, makes its materials and adds it to
// Home's scene; for a known one it moves it; what is no longer in the list is taken away. The list can be
// of any length, but one system keeps only two models, "left" and "right".
//
// So SlimeQuest makes its own ControllerRenderingSystems with Home's own function for that, one for every
// model, gives them lists of trackers right after Home gave its system the controllers, and answers when
// Home asks OpenXR for the model of a key that is ours. What to show comes from the app (feed.h).
#include "trackers.h"

#include <inttypes.h>
#include <math.h>
#include <string.h>

#include <vector>

#include "align.h"
#include "feed.h"
#include "log.h"
#include "shell_class.h"

namespace sq_trackers {
namespace {

using namespace sq_shell;

/* ---- What Home's code works with ------------------------------------------------------------------- */

/** One controller in the list. */
struct Controller {
  int32_t id;
  uint32_t side;  // 4 = the first model ("left"), 2 = the second ("right")
  float world[16];  // column by column
  float alpha;
  uint32_t buttons;
  float axes[4];
  float battery[9];  // how many dots are lit, their color, the color of the others
  uint8_t visible;
};
static_assert(sizeof(Controller) == 0x88 && offsetof(Controller, alpha) == 0x48 &&
              offsetof(Controller, battery) == 0x60 && offsetof(Controller, visible) == 0x84);

/** Home's std::vector<Controller>. */
struct ControllerList {
  Controller *begin, *end, *capacity;
};

/** What a system remembers about the model of a side: OpenXR's key for it and its name. */
struct ModelInfo {
  uint64_t key;
  uint32_t version;
  uint32_t unused;
  char name[24];  // a short std::string: twice its length, then the text
};
static_assert(sizeof(ModelInfo) == 0x28);

constexpr int kShowFunction = 31;  // in ControllerRenderingSystem's table
constexpr size_t kRenderer = 0xb40, kScene = 0xc48, kModelInfo = 0xc68, kHaveModelInfo = 0xcb8;
constexpr size_t kHandAdjust = 0xb18, kHandAdjustBytes = 0x28;
/** Home draws controllers in its own frame or, when it wants them above everything, in a layer of their own. */
constexpr size_t kAboveAll = 0xc61, kAboveAllChanged = 0xc62;
/** That layer (negative = none), and whether the objects still have to move to it. */
constexpr size_t kLayer = 0xc50, kLayerChanged = 0xc60;
constexpr int kApplyLayerFunction = 7;  // Home calls it every frame, but only for the system it knows
constexpr uint32_t kReadsLayerChanged = 0x39400000 | kLayerChanged << 10;  // ldrb w?, [x0, #kLayerChanged]
/** The list is a part of what Home tells about a frame. Before it is the user's place in Home's world: the
 * matrix from OpenXR's play area to that world. It changes when the user moves or turns with the controllers
 * or hands, and Home's camera, hands and controllers are moved by it. */
constexpr ptrdiff_t kUserOrigin = 0x24 - 0x110;  // from the list
/** Sizes that must be in the function's code, or its data is laid out in another way than we know. */
constexpr uint32_t kSizes[] = {sizeof(Controller), 0xc0, 0x530};

using Show = bool (*)(void *system, ControllerList *list);
Show g_show;
void (*g_apply_layer)(void *system);
void *(*g_create_system)();

/* ---- Our models ------------------------------------------------------------------------------------ */

struct XrRenderModelLoadInfoFB {
  XrStructureType type;
  void *next;
  uint64_t modelKey;
};
struct XrRenderModelBufferFB {
  XrStructureType type;
  void *next;
  uint32_t bufferCapacityInput, bufferCountOutput;
  uint8_t *buffer;
};
XrResult (*g_load_model)(XrSession, const XrRenderModelLoadInfoFB *, XrRenderModelBufferFB *);

XrResult load_model(XrSession session, const XrRenderModelLoadInfoFB *info, XrRenderModelBufferFB *out) {
  // Our models' names are hashes, OpenXR's own keys are small numbers.
  const size_t size = sq_feed::model(info->modelKey, nullptr, 0);
  if (size == 0) {
    return g_load_model(session, info, out);
  }
  out->bufferCountOutput = static_cast<uint32_t>(size);
  if (out->bufferCapacityInput == 0) return XR_SUCCESS;
  if (out->bufferCapacityInput < size) return -11;  // XR_ERROR_SIZE_INSUFFICIENT
  sq_feed::model(info->modelKey, out->buffer, out->bufferCapacityInput);
  return XR_SUCCESS;
}

/* ---- Showing them ---------------------------------------------------------------------------------- */

template <typename T>
T &field(void *object, size_t offset) {
  return *reinterpret_cast<T *>(static_cast<char *>(object) + offset);
}

/** Has [ours] show the model with [key]. Home forgets this for the whole system when one of its objects
 * goes away, and then asks OpenXR for the left controller's model instead. */
void remember_model(void *ours, uint64_t key) {
  ModelInfo &model = field<ModelInfo>(ours, kModelInfo);
  if (field<uint8_t>(ours, kHaveModelInfo) == 1 && model.key == key) return;
  static constexpr char kName[] = "SlimeQuest";
  memset(&model, 0, sizeof(model));
  model.key = key;
  model.version = 1;
  model.name[0] = static_cast<char>((sizeof(kName) - 1) << 1);
  memcpy(model.name + 1, kName, sizeof(kName));
  field<uint8_t>(ours, kHaveModelInfo) = 1;
}

/** Our own system, next to Home's one and in the same scene, for the model with [key]. */
void *make_system(void *home, uint64_t key) {
  void *ours = g_create_system();
  field<void *>(ours, kRenderer) = field<void *>(home, kRenderer);
  field<void *>(ours, kScene) = field<void *>(home, kScene);
  memcpy(&field<char>(ours, kHandAdjust), &field<char>(home, kHandAdjust), kHandAdjustBytes);
  remember_model(ours, key);
  return ours;
}

/** Draws the trackers wherever Home draws its controllers now. */
void follow_layer(void *home, void *ours) {
  if (const uint8_t above = field<uint8_t>(home, kAboveAll); field<uint8_t>(ours, kAboveAll) != above) {
    field<uint8_t>(ours, kAboveAll) = above;
    field<uint8_t>(ours, kAboveAllChanged) = 1;
  }
  if (const int64_t layer = field<int64_t>(home, kLayer); field<int64_t>(ours, kLayer) != layer) {
    field<int64_t>(ours, kLayer) = layer;
    field<uint8_t>(ours, kLayerChanged) = 1;
  }
}

/** The dots' look at a charge, the same as Home's for controllers (found in its code). */
void set_battery(float out[9], float level) {
  static constexpr float kLit[4] = {0.41f, 0.89f, 0.40f, 1}, kLow[4] = {1, 0.62f, 0.40f, 1};
  static constexpr float kCritical[4] = {1, 0.35f, 0.35f, 1}, kOff[4] = {0.38f, 0.38f, 0.38f, 1};
  out[0] = level > 0.75f ? 1 : level > 0.5f ? 0.65f : level > 0.25f ? 0.35f : level >= 0 ? 0.15f : 0;
  memcpy(out + 1, level > 0.2f ? kLit : level > 0.1f ? kLow : kCritical, sizeof(kLit));
  memcpy(out + 5, kOff, sizeof(kOff));
  if (level > 0.1f) return;
  // Fades from red to grey and back, changing direction every second.
  timespec now{};
  clock_gettime(CLOCK_MONOTONIC, &now);
  const float part = static_cast<float>(now.tv_nsec) * 1e-9f;
  const float grey = now.tv_sec % 2 == 0 ? part : 1 - part;
  for (int i = 1; i <= 4; i++) out[i] += (kOff[i - 1] - out[i]) * grey;
}

/** The user's place in Home's world for the frame [list] belongs to; null when that isn't what is there. */
const float *user_origin(const ControllerList *list) {
  const float *m = reinterpret_cast<const float *>(reinterpret_cast<const char *>(list) + kUserOrigin);
  auto near = [](float a, float b) { return fabsf(a - b) < 0.01f; };  // false for NaN
  auto dot = [m](int a, int b) { return m[a] * m[b] + m[a + 1] * m[b + 1] + m[a + 2] * m[b + 2]; };
  const bool good = m[3] == 0 && m[7] == 0 && m[11] == 0 && m[15] == 1 && near(dot(0, 0), 1) && near(dot(4, 4), 1) &&
                    near(dot(8, 8), 1) && near(dot(0, 4), 0) && near(dot(0, 8), 0) && near(dot(4, 8), 0) &&
                    fabsf(m[12]) < 10000 && fabsf(m[13]) < 10000 && fabsf(m[14]) < 10000;
  if (static int told = -1; told != good) {
    told = good;
    if (!good) LOGE("the user's place in Home isn't where we know it");
  }
  return good ? m : nullptr;
}

/** world = origin * world, column by column. */
void move_by(const float origin[16], float world[16]) {
  for (int i = 0; i < 4; i++) {
    float *v = world + i * 4;
    const float x = v[0], y = v[1], z = v[2], w = v[3];
    for (int k = 0; k < 3; k++) v[k] = origin[k] * x + origin[4 + k] * y + origin[8 + k] * z + origin[12 + k] * w;
  }
}

/** One of our systems. It keeps its model for good, and Home never takes its own apart while it runs, so we
 * don't know how to. Its objects aren't taken away either (see remember_model): those that aren't needed
 * now wait far below the floor, too small to see, for the next ones. */
struct Ours {
  void *system;
  uint64_t model;
  std::vector<Controller> list;
  size_t used;  // the first ones of the list
};
/** An object that waits. */
void put_away(Controller &c) {
  memset(c.world, 0, sizeof(c.world));
  c.world[0] = c.world[5] = c.world[10] = 0.001f;
  c.world[13] = -1000;
  c.world[15] = 1;
}
/** More models than anyone has; only looking for a good one by changing it many times gets there. */
constexpr size_t kMaxSystems = 48;

/** In place of Home's function, on the thread Home calls it on. */
bool show(void *home, ControllerList *list) {
  const bool result = g_show(home, list);
  static std::vector<Ours> systems;
  static std::vector<sq_feed::Object> objects;
  static void *scene = nullptr;
  if (void *now = field<void *>(home, kScene); now != scene) {
    // Another scene: what we made belongs to the old one.
    systems.clear();
    scene = now;
  }
  if (scene == nullptr) return result;

  sq_feed::get(objects);
  const float *origin = user_origin(list);
  for (Ours &o : systems) o.used = 0;
  for (const sq_feed::Object &object : objects) {
    Ours *ours = nullptr;
    for (Ours &o : systems)
      if (o.model == object.model) ours = &o;
    if (ours == nullptr) {
      if (systems.size() >= kMaxSystems) continue;
      ours = &systems.emplace_back(Ours{make_system(home, object.model), object.model, {}, 0});
    }
    Controller c{};
    c.side = 4;
    c.alpha = 1;
    c.visible = 1;
    memcpy(c.world, object.world, sizeof(c.world));
    if (!sq_align::to_home(c.world)) continue;
    if (origin != nullptr) move_by(origin, c.world);
    set_battery(c.battery, object.battery);
    if (ours->used == ours->list.size()) ours->list.emplace_back();
    c.id = static_cast<int32_t>((ours - systems.data()) * 1000 + static_cast<ptrdiff_t>(ours->used) + 1);
    ours->list[ours->used++] = c;
  }
  for (Ours &o : systems) {
    if (o.list.empty()) continue;
    for (size_t i = o.used; i < o.list.size(); i++) put_away(o.list[i]);
    remember_model(o.system, o.model);
    follow_layer(home, o.system);
    Controller *first = o.list.data();
    ControllerList all{first, first + o.list.size(), first + o.list.size()};
    g_show(o.system, &all);
    g_apply_layer(o.system);
  }
  return result;
}

}  // namespace

void start() {
  const ShellClass system = find_class("25ControllerRenderingSystem");
  if (system.functions == nullptr || system.create == nullptr) {
    LOGE("Home's controller drawing wasn't found (functions %p, create %p)", system.functions, system.create);
    return;
  }
  void **entry = system.functions + kShowFunction;
  void *apply_layer = system.functions[kApplyLayerFunction];
  if (!uses_numbers(skip_jump(*entry), 400, kSizes, sizeof(kSizes) / sizeof(kSizes[0])) ||
      !has_instruction(apply_layer, 20, kReadsLayerChanged, 0xFFFFFFE0)) {
    LOGE("Home's controller drawing is not the one we know");
    return;
  }
  g_create_system = system.create;
  g_apply_layer = reinterpret_cast<void (*)(void *)>(apply_layer);
  g_show = reinterpret_cast<Show>(*entry);
  if (replace_function(entry, reinterpret_cast<void *>(show)) == nullptr) LOGE("can't change Home's table");
  sq_feed::start();
}

PFN_xrVoidFunction wrap(const char *name, PFN_xrVoidFunction real) {
  if (real == nullptr || strcmp(name, "xrLoadRenderModelFB") != 0) return real;
  g_load_model = reinterpret_cast<decltype(g_load_model)>(real);
  return reinterpret_cast<PFN_xrVoidFunction>(load_model);
}

}  // namespace sq_trackers
