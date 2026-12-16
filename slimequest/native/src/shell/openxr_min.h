// The part of OpenXR 1.0 that SlimeQuest uses inside Home, written for SlimeQuest from the public
// specification (https://registry.khronos.org/OpenXR/). Names and layouts are the specification's.
#pragma once

#include <stdint.h>

using XrResult = int32_t;
using XrStructureType = int32_t;
using XrBool32 = uint32_t;
using XrFlags64 = uint64_t;
using XrTime = int64_t;
using XrDuration = int64_t;
using XrInstance = struct XrInstance_T *;
using XrSession = struct XrSession_T *;
using XrSpace = struct XrSpace_T *;
using XrSwapchain = struct XrSwapchain_T *;
using PFN_xrVoidFunction = void (*)();
using XrSystemId = uint64_t;

constexpr XrResult XR_SUCCESS = 0;
constexpr XrDuration XR_INFINITE_DURATION = INT64_MAX;

enum : XrStructureType {
  XR_TYPE_INSTANCE_CREATE_INFO = 3,
  XR_TYPE_SESSION_CREATE_INFO = 8,
  XR_TYPE_SWAPCHAIN_CREATE_INFO = 9,
  XR_TYPE_FRAME_END_INFO = 12,
  XR_TYPE_COMPOSITION_LAYER_PROJECTION = 35,
  XR_TYPE_COMPOSITION_LAYER_QUAD = 36,
  XR_TYPE_REFERENCE_SPACE_CREATE_INFO = 37,
  XR_TYPE_SPACE_LOCATION = 42,
  XR_TYPE_COMPOSITION_LAYER_PROJECTION_VIEW = 48,
  XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO = 55,
  XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO = 56,
  XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO = 57,
  XR_TYPE_COMPOSITION_LAYER_CUBE_KHR = 1000006000,
  XR_TYPE_COMPOSITION_LAYER_DEPTH_INFO_KHR = 1000010000,
  XR_TYPE_COMPOSITION_LAYER_CYLINDER_KHR = 1000017000,
  XR_TYPE_COMPOSITION_LAYER_EQUIRECT_KHR = 1000018000,
  XR_TYPE_COMPOSITION_LAYER_PASSTHROUGH_FB = 1000118003,
  XR_TYPE_COMPOSITION_LAYER_SETTINGS_FB = 1000204000,
  XR_TYPE_COMPOSITION_LAYER_DEPTH_TEST_FB = 1000212000,
};

struct XrVector3f { float x, y, z; };
struct XrQuaternionf { float x, y, z, w; };
struct XrPosef { XrQuaternionf orientation; XrVector3f position; };
struct XrFovf { float angleLeft, angleRight, angleUp, angleDown; };
struct XrOffset2Di { int32_t x, y; };
struct XrExtent2Di { int32_t width, height; };
struct XrRect2Di { XrOffset2Di offset; XrExtent2Di extent; };

/** The start of every OpenXR structure: enough to walk a "next" chain. */
struct XrBaseInStructure { XrStructureType type; const XrBaseInStructure *next; };

struct XrApplicationInfo {
  char applicationName[128];
  uint32_t applicationVersion;
  char engineName[128];
  uint32_t engineVersion;
  uint64_t apiVersion;
};
struct XrInstanceCreateInfo {
  XrStructureType type;
  const void *next;
  XrFlags64 createFlags;
  XrApplicationInfo applicationInfo;
  uint32_t enabledApiLayerCount;
  const char *const *enabledApiLayerNames;
  uint32_t enabledExtensionCount;
  const char *const *enabledExtensionNames;
};
struct XrSessionCreateInfo {
  XrStructureType type;
  const void *next;
  XrFlags64 createFlags;
  XrSystemId systemId;
};
struct XrReferenceSpaceCreateInfo {
  XrStructureType type;
  const void *next;
  int32_t referenceSpaceType;  // 1 = VIEW, 2 = LOCAL, 3 = STAGE, 1000426000 = LOCAL_FLOOR
  XrPosef poseInReferenceSpace;
};
struct XrSwapchainCreateInfo {
  XrStructureType type;
  const void *next;
  XrFlags64 createFlags;
  XrFlags64 usageFlags;  // 1 = color, 2 = depth/stencil, 0x20 = sampled
  int64_t format;        // VkFormat
  uint32_t sampleCount;
  uint32_t width;
  uint32_t height;
  uint32_t faceCount;
  uint32_t arraySize;
  uint32_t mipCount;
};
struct XrView {
  XrStructureType type;
  void *next;
  XrPosef pose;
  XrFovf fov;
};
struct XrSwapchainSubImage {
  XrSwapchain swapchain;
  XrRect2Di imageRect;
  uint32_t imageArrayIndex;
};
/** The start of every composition layer. */
struct XrCompositionLayerBaseHeader {
  XrStructureType type;
  const void *next;
  XrFlags64 layerFlags;  // 2 = blend with the texture's alpha, 4 = alpha is not premultiplied
  XrSpace space;
};
struct XrCompositionLayerProjectionView {
  XrStructureType type;
  const void *next;
  XrPosef pose;
  XrFovf fov;
  XrSwapchainSubImage subImage;
};
struct XrCompositionLayerProjection {
  XrStructureType type;
  const void *next;
  XrFlags64 layerFlags;
  XrSpace space;
  uint32_t viewCount;
  const XrCompositionLayerProjectionView *views;
};
struct XrCompositionLayerDepthInfoKHR {
  XrStructureType type;
  const void *next;
  XrSwapchainSubImage subImage;
  float minDepth, maxDepth, nearZ, farZ;
};
struct XrCompositionLayerDepthTestFB {
  XrStructureType type;
  const void *next;
  XrBool32 depthMask;
  int32_t compareOp;  // 0 never, 1 less, 2 equal, 3 less or equal, 4 greater, ... 7 always
};
struct XrFrameEndInfo {
  XrStructureType type;
  const void *next;
  XrTime displayTime;
  int32_t environmentBlendMode;
  uint32_t layerCount;
  const XrCompositionLayerBaseHeader *const *layers;
};

static_assert(sizeof(XrCompositionLayerProjectionView) == 96);
static_assert(sizeof(XrSwapchainCreateInfo) == 64);
static_assert(sizeof(XrFrameEndInfo) == 40);
