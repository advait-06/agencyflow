import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
/// <reference types="vitest" />
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

const apiTarget = process.env.VITE_API_PROXY_TARGET ?? "http://localhost:8000";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "local-ocr",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "recognition/eng.traineddata",
          source: gunzipSync(
            readFileSync(
              "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
            ),
          ),
        });
      },
    },
  ],
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: apiTarget, changeOrigin: true },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // Live tests need a running backend. They run only through `npm run test:live`.
    exclude: ["src/e2e/**", "node_modules/**"],
  },
});
