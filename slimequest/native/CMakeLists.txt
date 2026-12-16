# SlimeQuest's native parts, packed into the SlimeQuest Magisk module by server/android/build.gradle.kts
# (tasks configureSlimeQuestNative / buildSlimeQuestNative) with the NDK and CMake from local.properties:
#   libslimequest_zygisk.so -> zygisk/arm64-v8a.so   Zygisk library (runs inside app processes)
#   libsq_shell.so          -> shell/libsq_shell.so  SlimeQuest inside Home, loaded by the Zygisk library
#   sq_tracking             -> bin/sq_tracking        headset and controller poses from the system tracking
cmake_minimum_required(VERSION 3.22)
project(slimequest_native CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(slimequest_zygisk SHARED src/slimequest_zygisk.cpp)
target_compile_options(slimequest_zygisk PRIVATE -Wall -Wextra -fvisibility=hidden -fno-exceptions -fno-rtti)
# Only zygisk_module_entry is exported; strip everything else.
target_link_options(slimequest_zygisk PRIVATE -Wl,--gc-sections -Wl,--exclude-libs,ALL -s)
target_link_libraries(slimequest_zygisk PRIVATE log)

add_library(sq_shell SHARED
  src/shell/shell.cpp
  src/shell/import_hook.cpp
  src/shell/shell_class.cpp
  src/shell/trackers.cpp
  src/shell/feed.cpp
  src/shell/align.cpp
  src/shell/whole_frame.cpp)
target_compile_options(sq_shell PRIVATE -Wall -Wextra -fvisibility=hidden -fno-exceptions -fno-rtti
  -Wno-missing-field-initializers)
target_link_options(sq_shell PRIVATE -Wl,--gc-sections -Wl,--exclude-libs,ALL -s)
target_link_libraries(sq_shell PRIVATE log)

add_executable(sq_tracking src/tracking.cpp src/cores.cpp src/stations.cpp)
target_compile_options(sq_tracking PRIVATE -Wall -Wextra -fno-exceptions -fno-rtti)
target_link_options(sq_tracking PRIVATE -Wl,--gc-sections -s)
