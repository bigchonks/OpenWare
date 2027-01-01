import { defineConfig } from "vitest/config";
import { BaseSequencer, type TestSpecification } from "vitest/node";

// The validator's code tests. The harness runs this from the repository root with:
// OPENWARE_FILES    comma-separated test files to run (default: every validation test)
// OPENWARE_REPORT   JSON report path
// OPENWARE_WORKERS  parallel workers (default 2)
// OPENWARE_REVERSED  set to run the files from last to first
// and the settings tests/harness/validation.ts reads.

const files = (process.env.OPENWARE_FILES ?? "").split(",").filter((file) => file !== "");
const workers = Number(process.env.OPENWARE_WORKERS ?? "2");

/**
 * The files in one fixed order. What a command takes depends on what its process ran before it, so
 * runs that are compared have to go the same way.
 */
class InOrder extends BaseSequencer {
	override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
		const way = process.env.OPENWARE_REVERSED ? -1 : 1;
		return [...files].sort((a, b) => way * (a.moduleId < b.moduleId ? -1 : 1));
	}
}

export default defineConfig({
	test: {
		include: files.length > 0 ? files : ["tests/validation/**/*.test.ts"],
		environment: "node",
		globalSetup: ["tests/harness/headless-build.ts"],
		pool: "forks",
		// A worker runs many files, which share the tool's process (validation.ts).
		isolate: false,
		maxWorkers: workers,
		sequence: { sequencer: InOrder },
		testTimeout: 20_000,
		hookTimeout: 20_000,
		reporters: [
			"default",
			["json", { outputFile: process.env.OPENWARE_REPORT ?? "validation-report.json" }],
		],
	},
});
