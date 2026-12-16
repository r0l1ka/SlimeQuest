# SlimeQuest Magisk module

The SlimeQuest app needs this module. Gradle packs this folder into `slimequest-magisk.zip` inside the
app (task `packMagiskModule`). Once the app has root, it installs the module by itself into
`/data/adb/modules/slimequest` (and updates it when the app brings a different one). It does that with
plain file commands and never runs Magisk's own commands. The zip is still a normal Magisk module, so it
can also be installed in the Magisk app.

The module holds the system parts of SlimeQuest. The native ones are built from `slimequest/native` and
added when the module is packed:
- `zygisk/arm64-v8a.so` — SlimeQuest's Zygisk library: loads `shell/libsq_shell.so` into Home and does
  nothing in other apps. Magisk reads it only when the headset starts;
- `shell/libsq_shell.so` — SlimeQuest inside Home (`slimequest/native/src/shell`). Read again every time
  Home starts;
- `bin/sq_tracking` — headset and controller poses from the system tracking, run as root by the app
  (only reads; see `slimequest/native/src/tracking.cpp`).

Scripts must keep Unix line endings (see `.gitattributes`).

`module.prop` has a `build=` line: a fingerprint of the module files that Gradle works out when it packs the
module. The app compares the installed `module.prop` with its own, so changed native parts are installed
even when the version stays the same.

The native parts are built with the NDK and CMake named in `local.properties` (`slimequest.ndk.dir`,
`cmake.dir`).
