import react from '@vitejs/plugin-react';
import { defineConfig, PluginOption } from 'vite';
import { execSync } from 'child_process';
import { readFileSync } from 'fs';
import path from 'path';
import { visualizer } from 'rollup-plugin-visualizer';
import jotaiReactRefresh from 'jotai/babel/plugin-react-refresh';

const commitHash = execSync('git rev-parse --verify --short=8 HEAD').toString().trim();
const tagsAtHead = execSync('git --no-pager tag --sort -taggerdate --points-at HEAD')
  .toString()
  .split('\n')
  .map((tag) => tag.trim())
  .filter(Boolean);
// SlimeQuest: only SlimeVR's own tags count as the SlimeVR version. SlimeQuest's tags (sq-...) must not
// turn on SlimeVR's update check.
const versionTag = tagsAtHead.filter((tag) => !tag.startsWith('sq-'))[0] ?? '';
// If not empty then it's not clean
const gitCleanString = execSync('git status --porcelain').toString();
const gitClean = gitCleanString ? false : true;
if (!gitClean) console.log('Git is dirty because of:\n' + gitCleanString);

console.log(`version is ${versionTag || commitHash}${gitClean ? '' : '-dirty'}`);

// SlimeQuest: its own version (../slimequest.version, rules in docs/RELEASES.md) and the SlimeVR version
// it is based on (where it branches off SlimeVR's main), shown together in the top bar.
const sqFile = Object.fromEntries(
  readFileSync(path.resolve(__dirname, '../slimequest.version'), 'utf-8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => [
      line.slice(0, line.indexOf('=')).trim(),
      line.slice(line.indexOf('=') + 1).trim(),
    ])
);
const sqStage: string = sqFile.stage ?? '';
const sqNumbers: string = sqFile.version ?? '0.0.0.0';
const sqTag = `sq-${sqStage}${sqNumbers}`;
const sqRelease = gitClean && tagsAtHead.includes(sqTag);
const sqVersion = sqRelease
  ? `${sqStage}${sqNumbers}`
  : `${sqStage}${sqStage ? '/d' : 'd'}${sqNumbers}`;
function slimevrBase(): string {
  try {
    const base = execSync('git merge-base HEAD upstream/main').toString().trim();
    try {
      return execSync(`git describe --tags --exact-match ${base}`, {
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .toString()
        .trim();
    } catch {
      return base.slice(0, 8);
    }
  } catch {
    return versionTag || commitHash;
  }
}
const slimevrVersion = slimevrBase() + (gitClean ? '' : '-dirty');
console.log(`SlimeQuest ${sqVersion}, based on SlimeVR ${slimevrVersion}`);

// Detect fluent file changes
export function i18nHotReload(): PluginOption {
  return {
    name: 'i18n-hot-reload',
    handleHotUpdate({ file, server }) {
      if (file.endsWith('.ftl')) {
        console.log('Fluent files updated');
        server.hot.send({
          type: 'custom',
          event: 'locales-update',
        });
      }
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  define: {
    __COMMIT_HASH__: JSON.stringify(commitHash),
    __VERSION_TAG__: JSON.stringify(versionTag),
    __GIT_CLEAN__: gitClean,
    __SLIMEVR_VERSION__: JSON.stringify(slimevrVersion),
    __SQ_VERSION__: JSON.stringify(sqVersion),
    __SQ_TAG__: JSON.stringify(sqRelease ? sqTag : ''),
    __SQ_GITHUB__: JSON.stringify(sqFile.github ?? ''),
  },
  plugins: [
    react({ babel: { plugins: [jotaiReactRefresh] } }),
    i18nHotReload(),
    visualizer() as PluginOption,
  ],
  build: {
    target: 'es2022',
    emptyOutDir: true,

    commonjsOptions: {
      include: [/solarxr-protocol/, /node_modules/],
    },

    sourcemap: true,
  },
  optimizeDeps: {
    esbuildOptions: {
      target: 'es2022',
    },
    needsInterop: ['solarxr-protocol'],
    include: ['solarxr-protocol'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        api: 'modern',
      },
    },
  },
});
