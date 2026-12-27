import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vite-plus';
import { commands } from './packages/core/test/commands.ts';
import { minifyEmbedded } from './tools/minify.ts';
import { SOFTWARE_GPU } from './tools/software-gpu.ts';

/** Both headers are required for SharedArrayBuffer. */
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

const gpu = process.env['SOFTWARE_GPU'] ? SOFTWARE_GPU : [];

const chromium = (...args: string[]) => ({
  enabled: true,
  headless: true,
  // The default headless shell has no WebGPU; the full browser does.
  provider: playwright({ launchOptions: { channel: 'chromium', args } }),
  instances: [{ browser: 'chromium' as const }],
  screenshotFailures: false,
  commands,
});

const webkit = { browser: 'webkit' as const, provider: playwright() };

/**
 * Builds the standard library along, without its panic texts, which nothing
 * would display. Binaryen then drops what the compiler left behind.
 */
const BUILD_WASM = [
  `cargo build --release --target wasm32-unknown-unknown -Z build-std=core,alloc -Z panic-immediate-abort --config 'profile.release.panic="immediate-abort"'`,
  'wasm-opt -O3 --converge --enable-simd --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --strip-debug --strip-producers --strip-target-features target/wasm32-unknown-unknown/release/strata_wasm.wasm -o packages/wasm/strata.wasm',
].join(' && ');

export default defineConfig({
  plugins: [minifyEmbedded()],
  // Vite answers revalidation requests without these headers, which makes Safari block the workers.
  server: { headers: { ...headers, 'Cache-Control': 'no-store' } },
  preview: { headers },
  build: { target: 'esnext' },

  pack: {
    plugins: [minifyEmbedded()],
    // Each worker is its own entry, so `new URL('./engine.worker.js')` resolves in the output.
    entry: {
      '*': 'src/entries/*.ts',
      'engine.worker': 'src/render/engine.worker.ts',
    },
    format: 'esm',
    platform: 'browser',
    target: 'esnext',
    dts: true,
    minify: true,
    deps: { alwaysBundle: ['@strata/wasm'] },
    copy: ['src/theme.css', '../wasm/strata.wasm'],
  },

  test: {
    expect: { poll: { timeout: 3000 } },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['packages/*/test/**/*.unit.test.ts'],
          benchmark: { include: [] },
        },
      },
      {
        extends: true,
        test: {
          name: 'browser',
          include: ['{apps,packages}/*/test/**/*.browser.test.ts'],
          benchmark: { include: ['packages/*/test/**/*.bench.ts'] },
          browser: {
            ...chromium(...gpu),
            traceView: true,
            // Only Chromium can draw without a graphics card.
            instances: [{ browser: 'chromium' }, ...(process.env['SOFTWARE_GPU'] ? [] : [webkit])],
          },
        },
      },
      {
        extends: true,
        test: {
          name: 'firefox',
          include: ['{apps,packages}/*/test/**/*.browser.test.ts'],
          benchmark: { include: [] },
          browser: {
            enabled: true,
            // Without a window, Firefox turns the GPU off.
            headless: false,
            ui: false,
            provider: playwright(),
            instances: [{ browser: 'firefox' }],
            screenshotFailures: false,
            commands,
          },
        },
      },
      {
        extends: true,
        test: {
          name: 'visual',
          include: ['packages/*/test/**/*.visual.ts'],
          benchmark: { include: [] },
          browser: {
            ...chromium(...SOFTWARE_GPU, '--force-color-profile=srgb'),
            viewport: { width: 700, height: 500 },
            expect: {
              toMatchScreenshot: {
                comparatorName: 'pixelmatch',
                // Leaves room for text smoothing, but not for a moved label or a missing mark.
                comparatorOptions: { threshold: 0.1, allowedMismatchedPixelRatio: 0.002 },
              },
            },
          },
        },
      },
      {
        extends: true,
        test: {
          name: 'gpu',
          include: ['packages/*/test/**/*.gpu.ts'],
          benchmark: { include: [] },
          testTimeout: 60_000,
          // Without this flag Chromium rounds GPU timestamps to 0.1 ms.
          browser: chromium(...gpu, '--enable-webgpu-developer-features'),
        },
      },
    ],
  },

  fmt: {
    singleQuote: true,
    printWidth: 110,
    ignorePatterns: ['**/dist/**', '**/cache/**', 'pnpm-lock.yaml'],
  },
  lint: {
    ignorePatterns: ['**/dist/**', '**/cache/**', 'target/**'],
    options: { typeAware: true, typeCheck: true },
  },

  run: {
    tasks: {
      dev: {
        command: 'vp -C apps/docs exec vitepress dev --port 5173',
        dependsOn: ['build:wasm'],
        cache: false,
      },
      'docs:build': {
        command: 'vp -C apps/docs exec vitepress build',
        dependsOn: ['build:wasm'],
        cache: false,
      },
      // `vitepress preview` leaves out the headers that charts need.
      'docs:preview': {
        command: 'vp preview apps/docs --config vite.config.ts --outDir .vitepress/dist',
        dependsOn: ['docs:build'],
        cache: false,
      },
      'build:wasm': {
        command: BUILD_WASM,
        cache: {
          input: [
            'Cargo.*',
            '.cargo/**',
            'rust-toolchain.toml',
            'vite.config.ts',
            'packages/wasm/Cargo.toml',
            'packages/wasm/src/**',
          ],
        },
      },
      build: { command: 'vp -C packages/core pack', dependsOn: ['build:wasm'] },
      test: {
        command: 'vp test run --project unit --project browser',
        dependsOn: ['build:wasm'],
        cache: false,
      },
      // Opens a window.
      'test:firefox': {
        command: 'vp test run --project firefox',
        dependsOn: ['build:wasm'],
        cache: false,
      },
      'test:visual': {
        command: 'vp test run --project visual',
        dependsOn: ['build:wasm'],
        cache: false,
      },
      'test:visual:update': {
        command: 'vp test run --project visual --update',
        dependsOn: ['build:wasm'],
        cache: false,
      },
      'test:rust': { command: 'cargo test --quiet', cache: false },
      // One after another: benchmarks that run together measure each other.
      bench: { command: 'vp run bench:rust && vp run bench:js && vp run bench:gpu', cache: false },
      'bench:rust': { command: 'cargo bench', cache: false },
      'bench:js': {
        command:
          'vp test bench --project "browser (chromium)" --reporter=default --reporter=json --outputFile.json=.bench/js.json',
        dependsOn: ['build:wasm'],
        cache: false,
      },
      'bench:gpu': { command: 'vp test run --project gpu', dependsOn: ['build:wasm'], cache: false },
      size: { command: 'node tools/check-size.ts', dependsOn: ['build:wasm'], cache: false },
      'verify:package': { command: 'node tools/verify-package.ts', dependsOn: ['build'], cache: false },
      compare: {
        command:
          'node apps/comparison/build.ts && node apps/comparison/bench.ts line 1000000 && node apps/comparison/bench.ts scatter 1000000 strata,chartgpu,chartjs,echarts,plotly',
        dependsOn: ['build:wasm'],
        cache: false,
      },
      // macOS only. Measures the pages that `compare` has built.
      'compare:memory': {
        command:
          'node apps/comparison/memory.ts line && node apps/comparison/memory.ts scatter 1000000 strata,chartgpu,chartjs,echarts,plotly',
        cache: false,
      },
      'bench:save': { command: 'node tools/compare-benchmarks.ts --save', cache: false },
      'bench:compare': { command: 'node tools/compare-benchmarks.ts', cache: false },
    },
  },
});
