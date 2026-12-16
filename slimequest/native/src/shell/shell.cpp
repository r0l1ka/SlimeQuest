// SlimeQuest's part inside Home (com.oculus.vrshell), packed as shell/libsq_shell.so and loaded by
// slimequest_zygisk.cpp. It stands in Home's calls to OpenXR (whole_frame.h, align.h) and has Home
// show the trackers next to its controllers (trackers.h).
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#include "align.h"
#include "guard.h"
#include "import_hook.h"
#include "log.h"
#include "openxr_min.h"
#include "trackers.h"
#include "whole_frame.h"

namespace {

using namespace sq_shell;

XrResult (*g_create_session)(XrInstance, const XrSessionCreateInfo *, XrSession *);
XrResult (*g_create_swapchain)(XrSession, const XrSwapchainCreateInfo *, XrSwapchain *);
XrResult (*g_end_frame)(XrSession, const XrFrameEndInfo *);

XrResult create_session(XrInstance instance, const XrSessionCreateInfo *info, XrSession *out) {
  sq_guard::session_started();
  return g_create_session(instance, info, out);
}

XrResult create_swapchain(XrSession session, const XrSwapchainCreateInfo *info, XrSwapchain *out) {
  XrResult r = g_create_swapchain(session, info, out);
  if (r == XR_SUCCESS) sq_whole_frame::swapchain_created(*out, info);
  return r;
}

XrResult (*g_locate_views)(XrSession, const void *, void *, uint32_t, uint32_t *, XrView *);

XrResult locate_views(XrSession session, const void *info, void *state, uint32_t capacity, uint32_t *count,
                      XrView *views) {
  XrResult r = g_locate_views(session, info, state, capacity, count, views);
  if (r == XR_SUCCESS && capacity > 0) sq_whole_frame::views_located(*count, views);
  return r;
}

XrResult (*g_get_proc)(XrInstance, const char *, PFN_xrVoidFunction *);

XrResult get_proc(XrInstance instance, const char *name, PFN_xrVoidFunction *out) {
  XrResult r = g_get_proc(instance, name, out);
  if (r == XR_SUCCESS) *out = sq_trackers::wrap(name, *out);
  return r;
}



/** Where Home draws this frame from. */
void tell_head(const XrFrameEndInfo *info) {
  for (uint32_t i = 0; i < info->layerCount; i++) {
    const XrCompositionLayerBaseHeader *layer = info->layers[i];
    if (layer == nullptr || layer->type != XR_TYPE_COMPOSITION_LAYER_PROJECTION) continue;
    auto *projection = reinterpret_cast<const XrCompositionLayerProjection *>(layer);
    if (projection->viewCount != 2) continue;
    sq_align::home_frame(info->displayTime, projection->views[0].pose, projection->views[1].pose);
    return;
  }
}

XrResult end_frame(XrSession session, const XrFrameEndInfo *info) {
  tell_head(info);
  const XrFrameEndInfo *sent = sq_whole_frame::widen(info);
  XrResult r = g_end_frame(session, sent);
  if (r < 0 && sent != info) sq_whole_frame::refused(r);
  return r;
}

/** SlimeQuest's settings for Home, written by the app (HomeSettings.kt): lines "name value". */
constexpr const char *kSettings = "/data/data/com.oculus.vrshell/files/slimequest/settings";

void read_settings() {
  bool only_windows = false;
  if (FILE *f = fopen(kSettings, "re")) {
    char name[32];
    int value;
    while (fscanf(f, "%31s %d", name, &value) == 2)
      if (strcmp(name, "only_windows") == 0) only_windows = value != 0;
    fclose(f);
  }
  sq_whole_frame::set_only_windows(only_windows);
}

template <typename F>
ImportHook hook(const char *symbol, F *replacement, F **original) {
  return {symbol, reinterpret_cast<void *>(replacement), reinterpret_cast<void **>(original), false};
}

void *run(void *) {
  static ImportHook hooks[] = {
      hook("xrCreateSession", create_session, &g_create_session),
      hook("xrCreateSwapchain", create_swapchain, &g_create_swapchain),
      hook("xrLocateViews", locate_views, &g_locate_views),
      hook("xrEndFrame", end_frame, &g_end_frame),
      hook("xrGetInstanceProcAddr", get_proc, &g_get_proc),
  };
  constexpr int kCount = sizeof(hooks) / sizeof(hooks[0]);
  // Home loads libshell.so shortly after it starts. The linker lets us in only between whole loads.
  bool linked = false;
  for (int ms = 0; ms < 60'000 && !linked; ms += 2) {
    linked = hook_imports("/libshell.so", hooks, kCount);
    if (!linked) usleep(2'000);
  }
  if (!linked) LOGE("libshell.so was not loaded in a minute");
  if (linked) sq_trackers::start();
  for (const ImportHook &h : hooks)
    if (linked && !h.done) LOGE("%s was not found in libshell.so", h.symbol);
  for (int i = 0;; i++) {
    if (i == 40) sq_guard::survived();  // ten seconds
    read_settings();
    usleep(250'000);
  }
}

}  // namespace

extern "C" [[gnu::visibility("default")]] void sq_shell_start() {
  pthread_t thread;
  if (pthread_create(&thread, nullptr, run, nullptr) != 0) {
    LOGE("can't start SlimeQuest's thread");
    return;
  }
  pthread_detach(thread);
  // Home often ends by itself (exit(0)), several times while the headset boots: that is not a crash.
  atexit(sq_guard::survived);
}
