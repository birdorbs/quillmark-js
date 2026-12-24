// Node, real WASM, no environment shim: every test in this package runs against
// the installed `@quillmark/wasm`, and `engine-render.integration.test.ts` loads the real
// Typst backend, which is what the timeout is sized for.

import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: ['tests/**/*.test.ts'],
		setupFiles: ['./tests/setup.ts'],
		testTimeout: 60_000
	}
});
