#include "whole_frame.h"

#include <math.h>

#include <atomic>
#include <mutex>
#include <vector>

#include "log.h"

namespace sq_whole_frame {
namespace {

constexpr uint32_t kViews = 2;

std::atomic<bool> g_only_windows{false};
std::atomic<bool> g_refused{false};
std::mutex g_lock;
XrFovf g_fov[kViews];
bool g_have_fov;

struct Size {
  XrSwapchain swapchain;
  uint32_t width, height;
};
std::vector<Size> g_sizes;

/**
 * The length of the whole image along one side, from a part of it: the part ends at pixel [end], which is
 * [share] of the way. 0 when the numbers don't belong together.
 */
int whole_length(int end, float share, uint32_t most) {
  if (end <= 0 || !(share > 0.0001f) || share > 1.001f) return 0;
  const float exact = static_cast<float>(end) / share, length = roundf(exact);
  // Home's parts begin and end at whole pixels, so the length must come out whole too.
  if (fabsf(exact - length) > 0.35f || length < static_cast<float>(end) || length > static_cast<float>(most)) return 0;
  return static_cast<int>(length);
}

enum class Widened { YES, WHOLE_ALREADY, UNKNOWN };

/** Makes [view] cover everything that [whole] sees. */
Widened widen_view(XrCompositionLayerProjectionView &view, const XrFovf &whole) {
  const float left = tanf(whole.angleLeft), right = tanf(whole.angleRight);
  const float up = tanf(whole.angleUp), down = tanf(whole.angleDown);
  const float part_left = tanf(view.fov.angleLeft), part_right = tanf(view.fov.angleRight);
  const float part_up = tanf(view.fov.angleUp), part_down = tanf(view.fov.angleDown);
  if (!(right > left) || !(up > down)) return Widened::UNKNOWN;
  constexpr float kSame = 0.002f;
  if (part_left - left < kSame && right - part_right < kSame && up - part_up < kSame && part_down - down < kSame)
    return Widened::WHOLE_ALREADY;
  XrRect2Di &rect = view.subImage.imageRect;
  uint32_t most_width = 0, most_height = 0;
  for (const Size &s : g_sizes)
    if (s.swapchain == view.subImage.swapchain) most_width = s.width, most_height = s.height;
  const int width = whole_length(rect.offset.x + rect.extent.width, (part_right - left) / (right - left), most_width);
  const int height = whole_length(rect.offset.y + rect.extent.height, (up - part_down) / (up - down), most_height);
  if (width == 0 || height == 0) return Widened::UNKNOWN;
  // The other edges are not used above: they tell whether the part is what we think it is.
  if (fabsf((part_left - left) / (right - left) * static_cast<float>(width) - static_cast<float>(rect.offset.x)) > 1 ||
      fabsf((up - part_up) / (up - down) * static_cast<float>(height) - static_cast<float>(rect.offset.y)) > 1)
    return Widened::UNKNOWN;
  rect = {{0, 0}, {width, height}};
  view.fov = whole;
  return Widened::YES;
}

}  // namespace

void set_only_windows(bool on) {
  g_only_windows = on;
}

void refused(XrResult result) {
  g_refused = true;
  LOGE("the system refused the whole frame: %d", result);
}

void swapchain_created(XrSwapchain swapchain, const XrSwapchainCreateInfo *info) {
  std::lock_guard lock(g_lock);
  for (Size &s : g_sizes)
    if (s.swapchain == swapchain) {
      s = {swapchain, info->width, info->height};
      return;
    }
  g_sizes.push_back({swapchain, info->width, info->height});
}

void views_located(uint32_t count, const XrView *views) {
  if (count != kViews || views == nullptr) return;
  std::lock_guard lock(g_lock);
  for (uint32_t i = 0; i < kViews; i++) g_fov[i] = views[i].fov;
  g_have_fov = true;
}

const XrFrameEndInfo *widen(const XrFrameEndInfo *info) {
  if (g_only_windows || g_refused || info->layerCount == 0) return info;
  // Only Home's frame thread comes here.
  static std::vector<const XrCompositionLayerBaseHeader *> layers;
  static std::vector<XrCompositionLayerProjection> projections;
  static std::vector<XrCompositionLayerProjectionView> views;
  static XrFrameEndInfo changed;

  std::lock_guard lock(g_lock);
  if (!g_have_fov) return info;
  // Pointers into these go into the frame, so they must not grow while it is built.
  projections.clear();
  projections.reserve(info->layerCount);
  views.clear();
  views.reserve(info->layerCount * kViews);
  layers.assign(info->layers, info->layers + info->layerCount);
  for (const XrCompositionLayerBaseHeader *&layer : layers) {
    if (layer == nullptr || layer->type != XR_TYPE_COMPOSITION_LAYER_PROJECTION) continue;
    auto *projection = reinterpret_cast<const XrCompositionLayerProjection *>(layer);
    if (projection->viewCount != kViews) continue;
    XrCompositionLayerProjectionView wide[kViews] = {projection->views[0], projection->views[1]};
    const Widened first = widen_view(wide[0], g_fov[0]), second = widen_view(wide[1], g_fov[1]);
    if (first == Widened::UNKNOWN || second == Widened::UNKNOWN) continue;  // both eyes or none
    if (first != Widened::YES && second != Widened::YES) continue;
    const size_t at = views.size();
    views.insert(views.end(), wide, wide + kViews);
    projections.push_back(*projection);
    projections.back().views = views.data() + at;
    layer = reinterpret_cast<const XrCompositionLayerBaseHeader *>(&projections.back());
  }
  if (projections.empty()) return info;
  changed = *info;
  changed.layers = layers.data();
  return &changed;
}

}  // namespace sq_whole_frame
