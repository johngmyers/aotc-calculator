import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import yaml from "@rollup/plugin-yaml";

export default defineConfig({
  base: "/aotc-calculator/",
  plugins: [react(), yaml()],
  build: {
    rollupOptions: {
      input: {
        main: "index.html",
        dependents: "dependents.html",
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
  },
});
