// SlimeQuest's trackers inside Home, shown by the same code of Home that shows the controllers: it loads
// the model, lights it, draws the battery dots and shows it wherever controllers are seen (Home,
// passthrough, the menu over a VR app). Home draws nothing of ours by itself; see trackers.cpp.
#pragma once

#include "openxr_min.h"

namespace sq_trackers {

/** libshell.so is loaded and linked: finds Home's controller drawing in it. */
void start();
/** Home asks OpenXR for a function: the way to load controller models also gets to know our models. */
PFN_xrVoidFunction wrap(const char *name, PFN_xrVoidFunction real);

}  // namespace sq_trackers
