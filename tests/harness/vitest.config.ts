import { defineConfig } from "vitest/config";

// The unit tests of the owner's test support: the files of this folder and of the mutation tester in
// ../mutation. The validation tests of the projects are not among them: the harness runs those with
// vitest.validation.config.ts.

export default defineConfig({
	test: {
		root: `${import.meta.dirname}/..`,
		include: ["harness/*.test.ts", "mutation/*.test.ts"],
		environment: "node",
	},
});
