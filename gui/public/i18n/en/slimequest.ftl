# SlimeQuest strings (English). Kept apart from translation.ftl so upstream SlimeVR updates merge cleanly.
# This file is loaded after translation.ftl with overrides allowed, so it can also replace upstream strings
# (see "Upstream strings reworked for Quest" at the end). Russian: ../ru/slimequest.ftl

navbar-slimequest = SlimeQuest

slimequest-demo = You are viewing SlimeQuest outside of the headset app, so root, hotspot and module states are only examples.
slimequest-demo-short = Demo: example values
slimequest-back = Back
slimequest-title = SlimeQuest
# $device: headset model, for example "Quest Pro"
slimequest-subtitle = SlimeVR trackers connected straight to your { $device }.
slimequest-device-unknown = headset

## Tracker connection
slimequest-connection = Tracker connection
slimequest-connection-description = Choose how your trackers connect to the headset.
slimequest-connection-router = Through a router
slimequest-connection-router-description = Your trackers and headset use the same Wi-Fi network, just like with a PC.
slimequest-connection-hotspot = Headset hotspot (Experimental)
slimequest-connection-hotspot-description = The headset creates its own Wi-Fi network, no router needed.

## Hotspot
slimequest-hotspot = Headset hotspot
slimequest-hotspot-settings = Hotspot settings
slimequest-hotspot-description = Use the same network name and password that your trackers have saved as their backup network.
slimequest-wifi-hotspot-description = Your trackers will connect to the Wi-Fi network your headset creates. SlimeQuest has already made up a name and password for it: keep them, make up new ones or type your own. You will save them on your trackers with SlimeQuest-Helper.
slimequest-wifi-router-description = Your trackers will use the same Wi-Fi network as your headset. Make sure it is a 2.4 GHz network, trackers don't support 5 GHz.
slimequest-hotspot-tested = So far this has only been tested on Quest Pro.
slimequest-hotspot-network = Network
slimequest-hotspot-options = Hotspot options
slimequest-hotspot-options-description = How many trackers can join, which channel the hotspot uses and when it turns off.
slimequest-hotspot-ssid = SSID (Network name)
slimequest-hotspot-ssid-placeholder = SlimeQuest
slimequest-hotspot-password = Password
slimequest-hotspot-password-placeholder = 8 to 63 characters
slimequest-hotspot-password-saved = Saved, type to change it
slimequest-hotspot-generate = Generate network SSID and password
# $ssid: the network the trackers may already use
slimequest-hotspot-generate-warning = Trackers set up for the previous network ("{ $ssid }") will stop connecting until you save the new network on them with SlimeQuest-Helper.
slimequest-hotspot-generate-confirm = Change network SSID and Password
slimequest-hotspot-generate-cancel = Cancel
slimequest-hotspot-security = Security
slimequest-hotspot-security-wpa2 = WPA2
slimequest-hotspot-security-wpa2-description = Recommended. Works with every SlimeVR tracker.
slimequest-hotspot-security-wpa2_wpa3 = WPA2 / WPA3
slimequest-hotspot-security-wpa2_wpa3-description = Newer devices (trackers) use WPA3, ESP8266 trackers stay on WPA2.
slimequest-hotspot-security-open = Open
slimequest-hotspot-security-open-description = No password. Only for trackers that can't connect with one.
slimequest-hotspot-security-open-warning = Anyone nearby can join an open network and change your SlimeQuest settings. Only use it if your trackers can't connect with a password.
slimequest-hotspot-max_clients = Maximum devices (trackers)
slimequest-hotspot-max_clients-description = How many devices (trackers) can join the hotspot at once.
slimequest-hotspot-max_clients-value = { $count ->
    [one] { $count } device (tracker)
   *[other] { $count } devices (trackers)
}
slimequest-hotspot-channel = Channel
slimequest-hotspot-band = 2.4 GHz
slimequest-hotspot-channel-auto = Automatic
slimequest-hotspot-channel-number = Channel { $channel }
slimequest-hotspot-hidden = Hide SSID (Network name)
slimequest-hotspot-auto_start = Start the hotspot after SlimeQuest startup
slimequest-hotspot-auto_off = Turn off automatically
slimequest-hotspot-auto_off-description = Turns the hotspot off when no devices (trackers) have been connected for a while.
slimequest-hotspot-auto_off-never = Never
slimequest-hotspot-auto_off-minutes = After { $minutes } minutes
slimequest-hotspot-start = Start hotspot
slimequest-hotspot-stop = Stop hotspot
slimequest-hotspot-state-off = The hotspot is off.
slimequest-hotspot-state-starting = Starting the hotspot…
slimequest-hotspot-state-on = The hotspot is on.
slimequest-hotspot-state-on-clients = { $count ->
    [one] The hotspot is on, { $count } device (tracker) connected.
   *[other] The hotspot is on, { $count } devices (trackers) connected.
}
slimequest-hotspot-state-stopping = Stopping the hotspot…
slimequest-hotspot-state-failed = The hotspot could not be started.
slimequest-hotspot-state-unknown = Checking the hotspot…
slimequest-hotspot-devices = Connected devices
slimequest-hotspot-devices-off = The hotspot is off.
slimequest-hotspot-devices-count = { $count ->
    [0] No devices yet.
    [one] { $count } device
   *[other] { $count } devices
}
slimequest-hotspot-devices-unknown = Unknown device
slimequest-hotspot-devices-now = under a minute
slimequest-hotspot-devices-minutes = { $minutes } min
slimequest-hotspot-devices-hours = { $hours } h { $minutes } min
slimequest-hotspot-devices-state-online = Connected to the SlimeVR server
slimequest-hotspot-devices-state-lost = On Wi-Fi, lost the SlimeVR server
slimequest-hotspot-devices-state-wifi = On Wi-Fi, not connected to the SlimeVR server
slimequest-hotspot-devices-state-other = On Wi-Fi, not a known tracker
slimequest-hotspot-devices-mac = MAC address
slimequest-hotspot-devices-ip = IP address
slimequest-hotspot-devices-host = Network name
slimequest-hotspot-devices-time = Connected for
slimequest-hotspot-devices-security = Security
slimequest-hotspot-devices-security-open = Open
slimequest-hotspot-devices-security-wpa2 = WPA2
slimequest-hotspot-devices-security-wpa3 = WPA3
slimequest-hotspot-devices-security-other = Other
slimequest-hotspot-devices-signal = Signal
slimequest-hotspot-devices-open = Open tracker
slimequest-hotspot-devices-open-main = Open main tracker
slimequest-hotspot-devices-open-extension = Open extension tracker
slimequest-hotspot-devices-name = "{ $tracker }" as "{ $parts }"
slimequest-hotspot-devices-wifi = Headset hotspot
slimequest-hotspot-devices-disconnect = Disconnect
slimequest-hotspot-save_apply = Save & Apply
slimequest-hotspot-save = Save
slimequest-hotspot-discard = Discard
slimequest-hotspot-restart = Restart
# Shown in red when something went wrong. $message: one of the messages below
slimequest-hotspot-error = ERROR: { $message }
slimequest-hotspot-error-no_network = no network name is saved.
slimequest-hotspot-error-ssid_too_long = the network name is longer than 32 bytes.
slimequest-hotspot-error-password_length = the password must be 8 to 63 characters.
slimequest-hotspot-error-password_chars = the password can only have Latin letters, digits and symbols.
slimequest-hotspot-error-no_root = SlimeQuest has no root access.
slimequest-hotspot-error-start_failed = the system did not start the hotspot.
slimequest-hotspot-error-not_up = the hotspot did not come up.
slimequest-hotspot-error-stop_failed = the hotspot did not turn off.
slimequest-hotspot-error-keeps_stopping = the hotspot keeps turning off by itself, so SlimeQuest stopped restarting it.

## Quick controls (the Quest menu with the controllers and their battery)
slimequest-system_menu = Quick controls
slimequest-system_menu-description = Show your trackers' battery in Quick controls: all of them together, and the lowest one.
slimequest-show_in_system_menu = Show tracker battery in Quick controls
slimequest-system_menu-state-needs-scope = Turn SlimeQuest on in Vector, then open Quick controls.
slimequest-system_menu-state-off = Trackers in Quick controls are not ready yet.

slimequest-display = System display
slimequest-display-description = Your tracker models where the trackers are, on top of you in Home and passthrough, like in SteamVR.
slimequest-display-trackers = Show trackers in the system
slimequest-display-skeleton = Show the skeleton
slimequest-display-soft_reflections = Turn on soft reflections
slimequest-display-place = Trackers show up by themselves once they are connected and assigned to the body. An IMU only knows how it is turned, so the place comes from the skeleton: your body proportions and the resets matter.
slimequest-display-passthrough = Passthrough
slimequest-display-only_over_windows = Hide outside windows
slimequest-display-only_over_windows-description = Meta’s effect: in passthrough, hands, controllers and trackers are visible only over windows. Off: they are visible everywhere.

## System
slimequest-system = Background
slimequest-root-yes = Root available
slimequest-root-no = No root access
slimequest-root-unknown = Checking root…
slimequest-root-ask = Ask for root
# The SlimeQuest Magisk module: the app installs it by itself once it has root
slimequest-magisk-installed = Magisk module installed
slimequest-magisk-installing = Installing the Magisk module…
slimequest-magisk-failed = Couldn't install the Magisk module
slimequest-magisk-reboot = Magisk module: works after a restart
slimequest-magisk-disabled = Magisk module is turned off in Magisk
slimequest-magisk-missing = Magisk module not installed
slimequest-magisk-unknown = Checking the Magisk module…
slimequest-magisk-no_root = The Magisk module needs root
slimequest-magisk-install = Install
slimequest-magisk-retry = Try again
slimequest-magisk-open = Open Magisk
slimequest-keep_alive = Keep SlimeQuest running in the background
slimequest-battery_notification = Show battery in the notification
slimequest-system-description = Keep SlimeQuest working while it is not open.

## Advanced settings (/slimequest/settings)
slimequest-settings = Advanced settings
slimequest-settings-description = Quick controls, system display and background work
slimequest-settings-sidebar-headset = Headset

## QuestFBT (/slimequest/questfbt)
slimequest-fbt = QuestFBT
slimequest-fbt-description = Brings your trackers into apps and games on the headset. An app gets them through an FBT module made for it, or through its own QuestFBT support.
slimequest-fbt-card-description = Trackers in apps and games: FBT modules and apps with their own QuestFBT support.
# $modules: modules turned on, $apps: apps whose own support is on
slimequest-fbt-summary = { $modules ->
    [one] 1 module
   *[other] { $modules } modules
} on · { $apps ->
    [one] 1 app
   *[other] { $apps } apps
} with own support on
slimequest-fbt-open = Open QuestFBT
slimequest-fbt-on = QuestFBT is on
slimequest-fbt-off = QuestFBT is off: no app gets trackers
slimequest-fbt-demo = (example data)
slimequest-fbt-modules = FBT modules
slimequest-fbt-modules-description = Each module brings trackers into one app and can have its own settings.
slimequest-fbt-modules-none = No modules installed.
# $author: who made the module (first part of its id), $app: the app's name, $version: the module's version
slimequest-fbt-module-for = { $author } · for { $app } · { $version }
slimequest-fbt-module-for-missing = { $author } · for { $package } (not installed) · { $version }
slimequest-fbt-module-settings = Settings
slimequest-fbt-module-no-page = This module has no settings.
slimequest-fbt-module-missing = No module with this id is installed.
slimequest-fbt-modules-one-per-app = Several modules can be installed for one app, but only one of them is on at a time.
slimequest-fbt-repository = Module repository
slimequest-fbt-repository-soon = Modules for every QuestFBT build. Not online yet.
slimequest-fbt-repository-open = Browse
slimequest-fbt-apps = Apps
slimequest-fbt-apps-description = Apps built with QuestFBT support. When a module for the same app is on, the module is used instead.
slimequest-fbt-apps-none = No installed app has QuestFBT support.
slimequest-fbt-app-supported = Has QuestFBT support
slimequest-fbt-app-module = No own support · works through the { $module } module
slimequest-fbt-app-unsupported = Not supported
slimequest-fbt-app-overridden = Its own support isn't used while the { $module } module is on. Turn the module off to use it again.
slimequest-fbt-apps-others = { $count ->
    [one] 1 app
   *[other] { $count } apps
} without QuestFBT support
slimequest-fbt-phase-noroot = QuestFBT needs root. It is installed as soon as SlimeQuest has root.
slimequest-fbt-phase-installing = Installing QuestFBT…
# $error: why it failed (English, from QuestFBT)
slimequest-fbt-phase-failed = QuestFBT could not be installed: { $error }
slimequest-fbt-phase-retry = Try again
# $app: the other app that manages QuestFBT
slimequest-fbt-phase-conflict = QuestFBT is already managed by { $app }. Two apps can't manage it at once: keep only one of them on the headset.
slimequest-fbt-phase-reboot = QuestFBT was installed or updated. Restart the headset for it to work.
# $count: trackers SlimeQuest gives QuestFBT, $version: QuestFBT's version
slimequest-fbt-trackers = QuestFBT { $version } · SlimeQuest gives it { $count ->
    [one] 1 tracker
   *[other] { $count } trackers
}
# $id, $author, $app, $version: about the module
slimequest-fbt-module-about = { $id } · { $author } · for { $app } · { $version }
# $min, $max, $unit: the allowed range of a number setting
slimequest-fbt-setting-range = From { $min } to { $max } { $unit }
slimequest-fbt-setting-reset = Default
slimequest-fbt-setting-restart = Changes take effect when the app starts next.

## Information & Status (/slimequest/status)
slimequest-info = Information & Status
slimequest-info-open = Open Information & Status
slimequest-info-description = The app, its QuestFBT module and your headset.
slimequest-info-app = App
slimequest-info-app-version = SlimeQuest version
slimequest-info-root = Root access
slimequest-info-vector = Vector access
slimequest-info-vector-on = Available
slimequest-info-vector-no_app = Not installed (recommended for interface features and integrations)
slimequest-info-vector-module_off = Vector's Magisk module is off
slimequest-info-vector-unknown = Waits for root
slimequest-info-module = QuestFBT Magisk module
slimequest-info-module-description = Lets apps and games on the headset use your trackers. FBT modules work through it.
slimequest-info-module-state = State
slimequest-info-module-version = Version
slimequest-info-module-reinstall = Reinstall
slimequest-info-module-delete = Delete
slimequest-info-module-delete-warning = Without this module, FBT modules can't work. Delete it anyway? SlimeQuest installs it again the next time it starts with root.
slimequest-info-module-delete-cancel = Cancel
slimequest-info-system = System
slimequest-info-headset = Headset
# $model: model name, $codename: the system's codename (for example seacliff)
slimequest-info-headset-value = { $model } ({ $codename })
slimequest-info-controller-left = Left controller
slimequest-info-controller-right = Right controller
slimequest-info-controllers = Controllers
slimequest-info-controllers-none = The system lists none
# $model: the system's model number of a controller whose name isn't known
slimequest-info-controller-model = Model { $model }

## Setup
slimequest-setup-welcome = Welcome to SlimeQuest
slimequest-setup-welcome-description =
    SlimeQuest is a fork of SlimeVR that lets you use your trackers with your headset.
    Let's set up a few things first. You can change all of them later.
slimequest-setup-next = Next
slimequest-setup-back = Back
slimequest-setup-connection = How do your trackers connect?
slimequest-setup-streaming = Do you use SteamVR streaming? If so, which streaming app do you use?
slimequest-setup-streaming-vd = Virtual Desktop
slimequest-setup-streaming-steamlink = Steam Link
slimequest-setup-streaming-horizonlink = Meta Horizon Link
slimequest-setup-streaming-alvr = ALVR
slimequest-setup-streaming-none = I don't use streaming
slimequest-setup-streaming-unsupported = For now SlimeQuest only works with Virtual Desktop. Support for { $app } may come later.
slimequest-setup-vd-install = Trackers appear in SteamVR by themselves: SlimeQuest installs the Virtual Desktop module and turns it on.
slimequest-setup-vd-settings = In Virtual Desktop, enable "Forward tracking data to PC" and "Emulate SteamVR Vive trackers".
slimequest-setup-vd-later = No problem. If you start streaming later, look in the SlimeQuest tab under QuestFBT.
slimequest-setup-system_menu-vector = For this to work, turn SlimeQuest on in Vector.
slimequest-setup-done = You're all set!
slimequest-setup-done-description = SlimeVR and SlimeQuest are ready to go.
slimequest-setup-finish = Finish

## About
slimequest-about-description =
    SlimeQuest is an unofficial fork of SlimeVR Server for Meta Quest. It is not made or endorsed by SlimeVR.
    Written by AI (Claude) under the direction of the author. Open source under MIT OR Apache-2.0, like SlimeVR.

## Upstream strings reworked for Quest (override translation.ftl)

onboarding-automatic_proportions-requirements-descriptionv2 =
    You have at least enough trackers to track your feet (generally 5 trackers).
    You have your trackers and headset on and are wearing them.
    Your trackers are connected to SlimeQuest and are working properly (ex. no stuttering, disconnecting, etc).
    SlimeQuest is receiving your headset position (this works by itself once SlimeQuest has root).
    Your tracking is working and is accurately representing your movements (ex. you have performed a full reset and they move the right direction when kicking, bending over, sitting, etc).
slimequest-close = Close
slimequest-connect-description = Trackers connect to the headset over Wi-Fi. A new tracker needs the network saved on it once.
slimequest-connect-guide = New tracker
slimequest-connect-step-helper = Install SlimeQuest-Helper on an Android phone or a PC.
slimequest-connect-step-helper-link = Download link coming soon.
slimequest-connect-step-cable = Connect the tracker by USB and open the Helper.
slimequest-connect-step-network-hotspot = Enter this network:
slimequest-connect-step-network-router = Enter your 2.4 GHz Wi-Fi network (the headset's).
slimequest-connect-step-on = Turn the tracker on. It will appear on the right.
slimequest-connect-placeholder = Guide placeholder: the tracker setup guide will be here.

# The server stops answering on a busy headset more often than it really crashes.
websocket-connection_lost = Lost the connection to the server
websocket-connection_lost-desc = It didn't come back within 15 seconds. Usually this isn't a crash: the headset was too busy (for example with streaming to a PC) and the server stopped answering in time. SlimeQuest keeps reconnecting; closing the stream or other apps helps.
slimequest-reconnecting = Lost the connection to the server, reconnecting… The headset is probably busy.

## Tracker models
slimequest-models = Tracker models
slimequest-models-description = Choose how your trackers look. You can use the SlimeVR tracker or import your own model, for example the case you printed.
slimequest-models-card-description = Choose how your trackers look in SlimeQuest.
slimequest-models-card-all_slimevr = All trackers show the SlimeVR models.
slimequest-models-open = Tracker models
slimequest-models-library = Imported models
slimequest-models-builtin = Built into SlimeVR
slimequest-models-builtin-tracker = SlimeVR tracker
slimequest-models-builtin-extension = SlimeVR extension
slimequest-models-builtin-tracker-description = Main trackers without a model of their own show it.
slimequest-models-builtin-extension-description = Extra trackers without a model of their own show it.
slimequest-models-triangles = { $count } triangles
slimequest-models-parts-count = { $count ->
    [one] { $count } part
   *[other] { $count } parts
}
# $parts: the parts count, $triangles: the triangle count (both already worded)
slimequest-models-summary = { $parts } | { $triangles }
slimequest-models-rename = Rename
slimequest-models-parts = Parts
slimequest-models-parts-description = Case, lid and so on: turn and move them until they fit together.
slimequest-models-part-turn = Turn by 90°
# $axis: X, Y or Z
slimequest-models-part-turn-back = Turn 90° back around { $axis }
slimequest-models-part-turn-forward = Turn 90° around { $axis }
slimequest-models-part-move = Move (mm)
slimequest-models-part-color = Color
slimequest-models-part-color-original = Original
slimequest-models-part-color-custom = Custom
slimequest-models-preview-hint = Drag to look around. Axes: X red, Y green, Z blue.
slimequest-models-size = Size (%)
slimequest-models-size-mm = { $size } mm
slimequest-models-size-builtin = Not measured: worked out from the width of SlimeVR’s straps. If yours looks different, change the size.
slimequest-models-part-remove = Delete
slimequest-models-add_part = Add part
slimequest-models-delete = Delete model
slimequest-models-delete-warning = This model's turns, shifts or colours were changed. Delete it anyway?
slimequest-models-part-remove-warning = This part was turned, moved or painted. Delete it anyway?
slimequest-models-confirm-delete = Delete
slimequest-models-confirm-cancel = Cancel
slimequest-battery = Battery indicator
slimequest-battery-description = Four dots, like on the Quest controllers: green, orange below 20%, blinking red below 10%.
slimequest-battery-add = Add
slimequest-battery-remove = Remove
slimequest-battery-add_another = Add another
slimequest-battery-choose_hint = Each tracker can show a different one: choose it in "Your trackers".
slimequest-battery-number = Indicator { $number }
slimequest-battery-choice = Battery: indicator { $number }
slimequest-battery-click_hint = Click the model above to put the dots roughly in place, then set them exactly here. 0 is the middle of the model.
slimequest-battery-position = Position (mm)
slimequest-battery-rotation = Rotate (°)
slimequest-battery-height = Height (mm)
slimequest-battery-size = Size (%)
slimequest-battery-shape = Shape
slimequest-battery-shape-bend = Follow the surface
slimequest-battery-shape-flat = Flat
slimequest-battery-preview_charge = Try a charge
slimequest-models-custom_count = { $count ->
    [one] { $count } tracker uses its own model.
   *[other] { $count } trackers use their own model.
}
slimequest-models-reset_all = Show the SlimeVR models on all
slimequest-models-import = Import model
slimequest-models-import-reading = Reading the file…
slimequest-models-import-reducing = Simplifying the model…
slimequest-models-import-saving = Saving the model…
slimequest-models-formats = GLB, glTF, STL or OBJ. Select all parts of a tracker at once.
slimequest-models-imported = { $name } was added.
slimequest-models-imported-reduced = { $name } was added and simplified from { $from } to { $to } triangles.
slimequest-models-error-format = { $name } is not a supported format.
slimequest-models-error-empty = { $name } has no model inside.
slimequest-models-error-gltf_external = { $name } uses separate files. Export it as a single GLB file and try again.
slimequest-models-error-failed = { $name } could not be imported.
slimequest-models-load_failed = This model could not be shown.
slimequest-models-trackers = Your trackers
slimequest-models-trackers-description = Pick a model for a single tracker. "Default" shows the SlimeVR model.
slimequest-models-trackers-empty = No trackers yet. Turn your trackers on and they will show up here.
slimequest-models-kind-main = Main tracker
slimequest-models-kind-extension = Extra tracker
slimequest-models-tracker-off = Off
slimequest-models-tracker = Tracker model
slimequest-models-tracker-description = The 3D model this tracker shows.
slimequest-models-follow_default = Default model
# $name: the default model this tracker uses
slimequest-models-follow_default-named = Default ({ $name })
