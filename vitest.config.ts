import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

const vuePlugin = vue();
const clientVue = {
  ...vuePlugin,
  transform: {
    ...vuePlugin.transform,
    handler(code: string, id: string, options: { ssr?: boolean }) {
      return vuePlugin.transform.handler.call(this, code, id, { ...options, ssr: false });
    },
  },
};

export default defineConfig({
  plugins: [clientVue],
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 15000,
  },
});
