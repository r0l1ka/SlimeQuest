#pragma once

#include <android/log.h>

#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, "SlimeQuest", "Home: " __VA_ARGS__)
