# SlimeQuest versions and releases

Release notes are in English.

## Version

The version lives in [`slimequest.version`](../slimequest.version) at the root of the repository. The GUI
(`gui/vite.config.ts`), the APK (`server/android/build.gradle.kts`) and the Magisk module all read it there.

A version is **a stage and four numbers**, for example `a0.2.2.5`.

| Stage | Meaning |
|---|---|
| `a` | alpha |
| `b` | beta |
| none | release, for example `1.0.0.0` |

| What changed | Number that goes up | Example |
|---|---|---|
| A small change: **every commit** | the last one | `0.2.2.5` → `0.2.2.6` |
| Small changes, a new function | the third one | `0.2.2.9` → `0.2.3.0` |
| Something new, backend work | the second one | `0.2.9.3` → `0.3.0.0` |
| A full release or a big update | the first one | `0.9.4.1` → `1.0.0.0` |

The numbers after the one that goes up go back to 0. Whoever makes a commit raises the last number in that
same commit.

Stages: `a0.2…` → `b0.6…` → release `1.0…`. The first version was **a0.2.2.5**, the first beta is **b0.6.0.0**.

## Release and dev builds

- **Release**: a build made exactly from the commit tagged `sq-<stage><version>` (for example `sq-a0.2.2.5`)
  with no uncommitted changes. Shown as `a0.2.2.5`.
- **Dev build**: any other build. Shown as `a/d0.2.2.5` (`d1.0.0.0` once there is no stage letter). File
  names use no slash: `SlimeQuest-a0.2.2.5-d.apk`.
- SlimeQuest's tags start with `sq-`, so they never mix with SlimeVR's tags. They also don't turn on
  SlimeVR's update check in the GUI.

## Version in the top bar

`SQ: a/d0.2.2.5`: the SlimeQuest version. In SlimeVR's Settings it also shows the SlimeVR version SlimeQuest
is based on, `SQ: a/d0.2.2.5 | 83941fd3-dirty`: SlimeVR's tag if there is one, otherwise the short commit
hash where SlimeQuest branches off `upstream/main`; `-dirty` means there are uncommitted changes.

Clicking it opens the SlimeQuest release on GitHub (the list of releases for a dev build). The repository is
the `github=` line of `slimequest.version`.

## GitHub release notes

Every release **must** say which SlimeVR version it is based on, even when SlimeVR has not been updated
since the previous release.

Finding the base:

```
git merge-base HEAD upstream/main
git log -1 --format="%h %ad %s" --date=short <hash from the first command>
git describe --tags --exact-match <hash>    (SlimeVR's tag, if it has one)
```

Template:

```
SlimeQuest a0.2.2.5

Based on SlimeVR Server: <tag or commit> (<commit date>)
SlimeVR since the previous release: updated / not updated

What's new:
- …

Installing:
- …

The app is in English and Russian.
```
