// What the SlimeQuest app wants shown in Home right now: it comes over SQ Feed (SqFeed.kt in the
// app, message OBJECTS), about as often as Home draws. The models are files the app puts into Home's folder.
#pragma once

#include <stdint.h>

#include <vector>

namespace sq_feed {

struct Object {
  int32_t id;
  uint64_t model;
  float world[16];  // column by column, in metres, in the app's play area (align.h)
  float battery;    // 0..1, negative = unknown
};

/** Starts listening to the app, on a thread of its own. */
void start();
/** What to show now, only objects whose model is here. Nothing when the app stopped sending. From Home's
 * drawing: the app is asked for objects only while this is being called. */
void get(std::vector<Object> &out);
/** Copies a model's file (.glb) to [out], or only tells its size when [out] is null; 0: no such model here. */
size_t model(uint64_t name, uint8_t *out, size_t room);

}  // namespace sq_feed
