import { defineConfig } from "vitest/config";

// The unit tests of the owner's test support: the files of this folder and of the mutation tester in
// ../mutation, and the test of several people in one document in ../live. The validation tests of the projects are not among them: the harness runs those with
// vitest.validation.config.ts.

export default defineConfig({
	test: {
		root: `${import.meta.dirname}/..`,
		include: ["harness/*.test.ts", "mutation/*.test.ts", "live/*.test.ts"],
		environment: "node",
	},
});
