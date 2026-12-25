import { defineConfig } from "vitest/config";

// Each case rebuilds a repo and runs its check several times, so give it time, and run a few side by side.
export default defineConfig({ test: { testTimeout: 60_000, hookTimeout: 60_000, maxConcurrency: 4, maxWorkers: 4 } });
