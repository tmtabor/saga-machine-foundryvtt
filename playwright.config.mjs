import { defineConfig } from '@playwright/test';

// The browser tests, which need a local copy of Foundry. The tests that don't are run by "npm test".
export default defineConfig({
    globalSetup: './tests/support/global-setup.mjs',
    outputDir: './test-results',
    reporter: [['list']],
    forbidOnly: false,

    // Each worker starts its own Foundry server. Foundry allows one login per user at a time on each server.
    workers: 1,
    fullyParallel: false,

    // A test that only sometimes passes is a bug to fix
    retries: 0,

    timeout: 60_000,
    expect: { timeout: 10_000 },
    use: {
        viewport: { width: 1500, height: 900 },
        actionTimeout: 10_000,
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
        // Lets the Foundry canvas run without a graphics card
        launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }
    },
    projects: [
        { name: 'foundry', testDir: './tests/foundry' },
        { name: 'e2e', testDir: './tests/e2e' }
    ]
});
