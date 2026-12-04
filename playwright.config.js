// Browser-Tests (Playwright). Jeder Test laeuft in einem frischen, isolierten
// Browser-Kontext mit leerem Speicher - echte Browserdaten werden nie benutzt.
const { defineConfig, devices } = require('@playwright/test');
const PORT = process.env.PORT || '5517';

module.exports = defineConfig({
    testDir: './tests/browser',
    timeout: 30000,
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: 0,
    reporter: process.env.CI ? [['list'], ['github']] : 'list',
    use: { baseURL: `http://127.0.0.1:${PORT}`, serviceWorkers: 'block' },
    webServer: {
        command: 'node tests/browser/server.js',
        url: `http://127.0.0.1:${PORT}/index.html`,
        reuseExistingServer: false,
        env: { PORT, APP_ROOT: process.env.APP_ROOT || '' },
    },
    projects: [
        { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
        { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
    ],
});
