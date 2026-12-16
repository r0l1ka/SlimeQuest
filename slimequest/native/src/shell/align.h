// Lines SlimeQuest's play area up with Home's. Both put the floor at 0, but Home centres its own again when
// it starts, and OpenXR doesn't tell how to get from one to the other. The headset is the same in both: the
// app sends where it was and when (feed.h), and Home's frames tell where it was then for Home.
#pragma once

#include "openxr_min.h"

namespace sq_align {

/** Home's frame that is shown at [time], seen from [eyes] (left, right). */
void home_frame(XrTime time, const XrPosef &left, const XrPosef &right);
/** The headset at [time] in the app's play area. */
void app_head(XrTime time, const XrPosef &head);
/** Moves a matrix (column by column) from the app's play area to Home's; false while that isn't known. */
bool to_home(float world[16]);

}  // namespace sq_align
