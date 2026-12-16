// eslint-disable-next-line spaced-comment
/// <reference types="vite/client" />

declare const __COMMIT_HASH__: string;
declare const __VERSION_TAG__: string;
declare const __GIT_CLEAN__: boolean;
/** SlimeQuest: the SlimeVR version SlimeQuest is based on, "-dirty" with uncommitted changes. */
declare const __SLIMEVR_VERSION__: string;
/** SlimeQuest: its own version, for example "a0.2.2.5" (release) or "a/d0.2.2.5" (dev build). */
declare const __SQ_VERSION__: string;
/** SlimeQuest: the release tag (sq-a0.2.2.5) of a release build; empty for a dev build. */
declare const __SQ_TAG__: string;
/** SlimeQuest: GitHub repository ("owner/name") with the releases; empty until it is published. */
declare const __SQ_GITHUB__: string;

interface Window {
  readonly __ANDROID__:
    | {
        isThere: () => boolean;
      }
    | undefined;
}

declare module 'tailwind-gradient-mask-image';

declare module '*?asset' {
  const content: string;
  export default content;
}

declare module '*?asset&asarUnpack' {
  const content: string;
  export default content;
}
