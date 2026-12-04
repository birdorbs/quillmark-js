// Node, against the workspace's built `quillmark` bin: the gate builds `packages/cli` before it runs the suite.

import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: ['tests/**/*.test.ts']
	}
});
