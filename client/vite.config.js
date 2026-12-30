import { sentryVitePlugin } from "@sentry/bundler-plugins/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Keep in step with vercel.json. The first two let the WASM fallback use several threads.
// The last two stop other sites from showing this one inside their own pages.
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
  "Content-Security-Policy": "frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
};

// Makes errors from the live site readable in Sentry. Uploads source maps only when
// SENTRY_AUTH_TOKEN is set, and never publishes them. Must stay the last plugin.
const sentry = () =>
  sentryVitePlugin({
    org: "sentinelvision",
    project: "sentinelvision-client",
    // The worker's maps are written to dist first, so they need deleting after the upload.
    sourcemaps: { filesToDeleteAfterUpload: "dist/**/*.map" },
    telemetry: false,
    // Would send the commit history, with email addresses.
    release: { setCommits: false },
    // A failed upload should not stop a deploy.
    errorHandler: (error) => console.warn("Could not upload source maps:", error.message),
  });

export default defineConfig({
  plugins: [react(), tailwindcss(), sentry()],
  // The video worker is built separately, with its own plugins.
  worker: { format: "es", plugins: () => [sentry()] },
  optimizeDeps: {
    include: ["@techstark/opencv-js"],
    // Pre-bundling would break the paths to the runtime's own files.
    exclude: ["onnxruntime-web"],
  },
  server: {
    headers,
    proxy: { "/api": "http://localhost:4000" },
  },
  preview: { headers },
  // No address, so errors made by the tests never reach Sentry.
  test: { environment: "jsdom", env: { VITE_SENTRY_DSN: "" } },
});
