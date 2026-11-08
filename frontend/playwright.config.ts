import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  use: {
    baseURL: process.env.PITPERKS_PREVIEW_URL || "http://localhost:3000",
    viewport: { width: 1440, height: 1080 },
    screenshot: "only-on-failure",
  },
})
