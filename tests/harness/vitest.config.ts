import { defineConfig } from "vitest/config";

// The unit tests of the harness's own support files in this folder. The validation tests of the
// projects are not among them: the harness runs those with vitest.validation.config.ts.

export default defineConfig({
	test: {
		root: import.meta.dirname,
		include: ["*.test.ts"],
		environment: "node",
	},
});
