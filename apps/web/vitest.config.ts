import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": import.meta.dirname, "server-only": `${import.meta.dirname}/test/empty.ts` } },
  test: { include: ["test/**/*.test.ts"] },
});
