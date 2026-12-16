// In passthrough Home draws its whole frame, but hands the system only the part around its windows: hands,
// controllers and trackers are cut off outside it. This gives the system the whole frame instead, unless
// the user wants Home's own way (SlimeQuest's advanced settings).
#pragma once

#include "openxr_min.h"

namespace sq_whole_frame {

/** Home's own way: only the part around the windows. Any thread. */
void set_only_windows(bool on);
void swapchain_created(XrSwapchain swapchain, const XrSwapchainCreateInfo *info);
/** What the eyes see in all, as the system told Home. */
void views_located(uint32_t count, const XrView *views);
/** The frame to pass on: [info] itself or a changed copy, good until the next call. */
const XrFrameEndInfo *widen(const XrFrameEndInfo *info);
/** The system refused the changed frame: Home's own frames go through untouched from now on. */
void refused(XrResult result);

}  // namespace sq_whole_frame
