import { defineConfig, devices } from '@playwright/test';

// Each run serves the app on its own port (PORT env, default 4173) and never reuses a
// server it did not start: two concurrent runs (e.g. mutate.py and a normal run) would
// otherwise silently test each other's copy of script.js.
const PORT = Number(process.env.PORT || 4173);
const BASE = `http://127.0.0.1:${PORT}`;

// Chromium (desktop + Pixel 7) by default. BROWSERS=all adds Firefox and WebKit
// (desktop Safari + iPhone) for cross-browser regression runs.
const projects = [
  { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
  { name: 'mobile-chromium',  use: { ...devices['Pixel 7'] } },
];
if (process.env.BROWSERS === 'all') projects.push(
  { name: 'desktop-firefox', use: { ...devices['Desktop Firefox'] } },
  { name: 'desktop-webkit',  use: { ...devices['Desktop Safari'] } },
  { name: 'mobile-webkit',   use: { ...devices['iPhone 13'] } },
);

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  // Locally a failure is a failure (no retries). On shared CI runners one retry absorbs load-
  // induced timing flakes; a test that only passes on retry is still listed as "flaky" in the
  // report (never hidden), and a real failure fails both attempts.
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['json', { outputFile: process.env.RESULTS_JSON || 'test-results/e2e-results.json' }]],
  use: { baseURL: BASE, contextOptions: { reducedMotion: 'reduce' }, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: { command: 'node tests/support/static-server.mjs', url: BASE, reuseExistingServer: false, env: { PORT: String(PORT) } },
  projects,
});
