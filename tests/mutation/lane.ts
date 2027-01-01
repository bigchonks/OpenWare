import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createVitest, type TestCase } from "vitest/node";
import { FROM_SOURCES } from "../harness/headless-build.ts";
import { REACH } from "./backend.ts";
import { type Run, reachFile, type Told } from "./lanes.ts";

// One lane of the mutation tester: a Vitest that stays open for one run after another, which saves
// starting it for each. Each run still gets a new process for its tests and another for the tool, so
// nothing carries over from one bug to the next. lanes.ts starts this inside the work tree and sends
// it a message for each run.

const root = process.cwd();
let run: Run | undefined;
let told: Told = { files: {}, seconds: 0 };
let written = 0;

function message(errors: readonly { message: string }[] | undefined): string {
	return (errors ?? [])
		.map((error) => error.message)
		.join("\n")
		.slice(0, 1000);
}

/** The file a test comes from: in a run of several, each has a suite of its own (`together`). */
function fileOf(test: TestCase): string {
	const [first = "", ...others] = run?.files ?? [];
	if (others.length === 0) return first;
	let part = test.parent;
	while (part.type === "suite" && part.parent.type === "suite") part = part.parent;
	return part.type === "suite" ? part.name : first;
}

/** Keeps a test's outcome, and ends the run at the first failure when that is all it is for. */
function finished(test: TestCase): void {
	const { state, errors } = test.result();
	if (state === "skipped" || state === "pending") return;
	const file = fileOf(test);
	const own = told.files[file] ?? { outcomes: {}, seconds: 0 };
	told.files[file] = own;
	own.outcomes[test.name] = state;
	own.seconds += (test.diagnostic()?.duration ?? 0) / 1000;
	if (state !== "failed") return;
	const failure = { file, test: test.name, message: message(errors) };
	if (/^(Test|Hook) timed out in /.test(failure.message)) told.late = true;
	told.failure ??= failure;
	if (run?.stopAtFailure) void vitest.cancelCurrentRun("test-failure");
}

// Bugs are switched on by the environment a tool's process starts with, and each tree keeps its own
// compiled code, so every run gets a process of its own that loads the sources.
process.env[FROM_SOURCES] = "1";
const vitest = await createVitest("test", {
	root,
	config: "tests/harness/vitest.validation.config.ts",
	watch: false,
	maxWorkers: 1,
	isolate: true,
	reporters: [{ onTestCaseResult: finished }],
});
await vitest.standalone();
const project = vitest.getRootProject();

/** A pattern of every test name but `names`, with or without a suite before them. */
function allBut(names: readonly string[]): RegExp {
	const exact = names.map((name) => name.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"));
	return new RegExp(`^(?!(?:.* )?(?:${exact.join("|")})$)`);
}

/**
 * Writes one test file that runs `files` in order, each with a tool process of its own unless they
 * share one, and gives its path. Its name is new each time, because Vite keeps what it has read of a file.
 */
function together({ files, reach, shared }: Run): string {
	const end = shared ? "" : "afterAll(endProcess); ";
	const parts = files.map((file) => {
		const own = JSON.stringify(reachFile(reach ?? "", file));
		const note = reach === undefined ? "" : `beforeAll(() => { process.env.${REACH} = ${own}; }); `;
		const load = `await import(${JSON.stringify(`../../${file}`)});`;
		return `describe(${JSON.stringify(file)}, async () => { ${note}${end}${load} });\n`;
	});
	written += 1;
	const path = `tests/validation/together-${process.pid}-${written}.test.ts`;
	const imports = `import { afterAll, beforeAll, describe } from "vitest";
import { endProcess } from "../harness/validation.ts";
`;
	writeFileSync(join(root, path), imports + parts.join(""));
	return path;
}

async function runOnce(next: Run): Promise<void> {
	const { files, skip, reach } = next;
	const started = performance.now();
	const options = skip.length > 0 ? { testNamePattern: allBut(skip) } : {};
	const [first = "", ...others] = files;
	const file = others.length > 0 ? together(next) : first;
	const env = { ...next.env, ...(reach === undefined ? {} : { [REACH]: reachFile(reach, first) }) };
	// The process of the tests takes its environment from this one as it starts.
	Object.assign(process.env, env);
	try {
		const spec = project.createSpecification(`${root}/${file}`, options);
		const { testModules, unhandledErrors } = await vitest.runTestSpecifications([spec]);
		const own = testModules.find((module) => module.moduleId === spec.moduleId);
		const broken = message([...(own?.errors() ?? []), ...(unhandledErrors as Error[])]);
		if (broken !== "") told.failure ??= { file, test: "", message: broken };
	} finally {
		for (const name of Object.keys(env)) delete process.env[name];
		if (others.length > 0) rmSync(join(root, file));
	}
	told.seconds = (performance.now() - started) / 1000;
}

process.on("message", async (next: Run) => {
	run = next;
	told = { files: {}, seconds: 0 };
	try {
		await runOnce(next);
	} catch (error) {
		told.fault = String(error);
	}
	process.send?.(told);
});

// Without the tester there is no one to work for: this ends the lane and everything it started.
process.on("disconnect", () => process.kill(-process.pid, "SIGKILL"));
process.send?.("ready");
