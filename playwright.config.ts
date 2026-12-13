import { defineConfig } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 3333);

// Runs the site and the agent together on the local backend, behind a test passcode.
// Uses the Chrome already installed, so no browser download is needed.
export default defineConfig({
  testDir: "e2e",
  timeout: 300_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: "list",
  use: { baseURL: `http://localhost:${port}`, channel: "chrome", viewport: { width: 1280, height: 800 } },
  webServer: {
    command: `vercel dev --local --listen ${port}`,
    url: `http://localhost:${port}/eve/v1/health`,
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
    // vercel dev starts the site and the agent as child processes; SIGINT lets it stop them too.
    gracefulShutdown: { signal: "SIGINT", timeout: 10_000 },
    env: { RADAR_BACKEND: "local", RADAR_PASSCODE: "e2e-passcode" },
  },
});
