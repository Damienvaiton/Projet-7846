import { defineConfig, devices } from "@playwright/test";

// The built app, as a phone would load it, in front of the API with fake services.
export default defineConfig({
  testDir: ".",
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: {
    ...devices["Pixel 7"],
    // Google Chrome as installed on the machine: nothing to download.
    channel: "chrome",
    baseURL: "http://localhost:4173",
    locale: "fr-FR",
    serviceWorkers: "block",
  },
  webServer: [
    {
      command: "tsx fake-server.ts",
      url: "http://127.0.0.1:3000/api/health",
    },
    {
      command: "npm run preview -w web",
      url: "http://localhost:4173",
      cwd: "..",
    },
  ],
});
