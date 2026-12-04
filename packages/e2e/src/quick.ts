import { readFileSync } from "node:fs";
import { relative, sep } from "node:path";
import { test } from "@playwright/test";

/**
 * How long a test that failed on the base waits for a control once its tool has started. A control
 * the base lacked is most likely still missing, so the test fails in 2 seconds instead of 10; one
 * that is there now appears well within it.
 */
export const QUICK_TIMEOUT_MS = 2_000;

let listed: Set<string> | undefined;

/** The harness's list of tests that failed on the base, from OPENWARE_QUICK_TESTS. */
function quickTests(): Set<string> {
	if (listed === undefined) {
		const path = process.env.OPENWARE_QUICK_TESTS;
		const rows = path ? (JSON.parse(readFileSync(path, "utf8")) as string[][]) : [];
		listed = new Set(rows.map((row) => row.join("\n")));
	}
	return listed;
}

/** Whether the running test failed on the base, keyed as the harness keys it: file, title, project. */
export function failsOnBase(): boolean {
	const tests = quickTests();
	if (tests.size === 0) return false;
	const info = test.info();
	const file = relative(info.project.testDir, info.file).split(sep).join("/");
	return tests.has([file, info.title, info.project.name].join("\n"));
}
