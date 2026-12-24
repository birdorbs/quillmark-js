// The suite spawns the built bin and loads the pages it lays, so it needs `dist/`: the root
// `build` states the order the packages are built in. A test may spawn several renders, which
// is what the timeout is sized for.

import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: ['tests/**/*.test.ts'],
		testTimeout: 120_000,
		hookTimeout: 120_000
	}
});
