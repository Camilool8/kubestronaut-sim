import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";

const fs = (await import("node:" + "fs")) as {
  readFileSync: (path: URL, encoding: "utf8") => string;
};

const chartUrl = new URL("../deploy/helm/kubestronaut-sim/Chart.yaml", import.meta.url);
const chart = fs.readFileSync(chartUrl, "utf8");
const appVersion = chart.match(/^appVersion:\s*"?([^"\s]+)"?/m)?.[1];
if (!appVersion) {
  throw new Error(`appVersion missing from ${chartUrl}`);
}

function novncHardwareCursor(): Plugin {
  return {
    name: "novnc-hardware-cursor",
    transform(code, id) {
      if (!id.replace(/\\/g, "/").endsWith("@novnc/novnc/core/util/cursor.js")) return;
      const patched = code.replace(
        "const useFallback = !supportsCursorURIs || isTouchDevice;",
        "const useFallback = !supportsCursorURIs;",
      );
      if (patched === code) {
        this.error("noVNC cursor fallback patch no longer matches; check @novnc/novnc upgrade");
      }
      return { code: patched, map: null };
    },
  };
}

export default defineConfig({
  plugins: [react(), novncHardwareCursor()],
  build: {
    outDir: "dist",

    target: "es2022",
  },

  optimizeDeps: {
    rolldownOptions: { transform: { target: "es2022" } },

    exclude: ["@novnc/novnc"],
  },
  server: {
    proxy: {
      "/api": "http://localhost:8080",
      "/desktop": {
        target: "http://localhost:8080",
        ws: true,
      },
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __COURSE_URL__: JSON.stringify("https://camilool8.github.io/kubestronaut-learn/"),
  },
  test: {
    environment: "jsdom",

    environmentOptions: { jsdom: { url: "http://localhost/" } },
    setupFiles: ["./src/test/setup.ts"],
  },
});
