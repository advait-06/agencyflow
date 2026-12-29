import { defineConfig } from "vitest/config";
import path from "node:path";

// Live tests talk to a real backend (E2E_API_URL). They are kept out of `npm test`.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    include: ["src/e2e/**/*.test.ts"],
    testTimeout: 20000,
  },
});
