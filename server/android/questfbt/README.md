# QuestFBT in SlimeQuest (QuestFBT-SQ)

SlimeQuest is a QuestFBT host: it installs QuestFBT, shows its settings in the SlimeQuest tab and gives it
the SlimeVR trackers. QuestFBT is a separate project; these are files from its build, not sources:

| File | From the QuestFBT build | Used as |
|---|---|---|
| `assets/questfbt-magisk.zip` | `build/questfbt-magisk-<v>.zip` | app asset, installed by `com.rolika.slimequest.fbt.QuestFbtHost` |
| `questfbt-host-<v>.aar` | `host/android/build/outputs/aar/questfbt-host-release.aar` | library `io.questfbt.host` |
| `assets/fbt-modules/virtual-desktop.zip` | `build/modules/questfbt-virtual-desktop-<v>.zip` | FBT module the app installs and turns on by itself |

To update: build QuestFBT (`./build.sh`), copy the files here, change the AAR name in
`../build.gradle.kts`. The app installs the new module by itself when its version differs.
