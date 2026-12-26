import { MUTANT, REACH, TEST_TIMEOUT } from "./backend.ts";

// The changes to the work tree's copy of two files of tests/harness, so that the real ones stay as
// strict as they are.
//
// validation.ts: a browser tool's process gets almost none of the test's environment and may write
// only its session folder. In the copy it is also told which bug is on, and may write to the run's
// own state folder: the switches it passes, and compiled code, which halves how long a large tool
// takes to start. The switches slow down code that works through a lot of sound, so a run also says
// how long a test may take. A run of several test files ends the process after each with endProcess.
//
// headless-child.ts: that process is ended from outside, before Node would write the compiled code,
// so the copy writes it as soon as the tool is loaded.

/** The memory a tool with a bug may take, as in the damaged-file tests: it may keep on taking more, and the machine has other work. */
const MEMORY_MB = 1536;

function replaced(source: string, from: string, to: string): string {
	if (source.split(from).length !== 2) {
		throw new Error(`The test support no longer has ${from} once; update support.ts`);
	}
	return source.replace(from, () => to);
}

/** The text of tests/harness/validation.ts, changed to run a tool with bugs in it. */
export function changedSupport(source: string, state: string): string {
	const names = [MUTANT, REACH, "NODE_COMPILE_CACHE"].map((name) => `"${name}"`).join(", ");
	const folder = JSON.stringify(state);
	const flags = [
		`"--permission"`,
		`"--allow-fs-read=" + ${folder}`,
		`"--allow-fs-write=" + ${folder}`,
	];
	const told = replaced(source, `["TZ", "LANG", "LC_ALL"]`, `["TZ", "LANG", "LC_ALL", ${names}]`);
	const allowed = replaced(told, `"--permission"`, flags.join(", "));
	const start = "function browserProcess(memory";
	const limited = replaced(allowed, `${start}?: number)`, `${start} = ${MEMORY_MB})`);
	const added = `
import { vi } from "vitest";
if (process.env.${TEST_TIMEOUT}) vi.setConfig({ testTimeout: Number(process.env.${TEST_TIMEOUT}) });
export function endProcess(): void {
	shared?.close();
	shared = undefined;
}
`;
	return limited + added;
}

/** The text of tests/harness/headless-child.ts, changed to keep the tool's compiled code. */
export function changedChild(source: string): string {
	const loaded = "// One request at a time, in the order they came";
	const keep = `(await import("node:module")).flushCompileCache();\n\n`;
	return replaced(source, loaded, keep + loaded);
}
