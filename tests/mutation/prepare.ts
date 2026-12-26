import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Backend, type Mutant, type Place, TEST_TIMEOUT } from "./backend.ts";
import { type FileTold, inLanes, type Lane, type Run, reachFile } from "./lanes.ts";
import type { Project } from "./project.ts";
import { makeTree, placeTool, type Source, writeSettings } from "./tree.ts";

// What a run needs before it tries a bug: the work tree with every bug behind its switch, the tests
// that pass on the tool as written, and the bugs each test file reaches.

/** A test file, with what the unbroken tool does in it. */
export interface TestFile {
	file: string;
	/** The tests that pass, which a bug can fail, and those left out because they fail anyway. */
	passing: string[];
	failing: string[];
	/** How long its tests take, and the numbers of the bugs whose switch it passes. */
	seconds: number;
	reaches: number[];
}

export interface Prepared {
	mutants: Mutant[];
	files: TestFile[];
}

export interface Setup {
	project: Project;
	source: Source;
	place: Place;
	backend: Backend;
	lanes: readonly Lane[];
	/** The validation test files to use. */
	files: readonly string[];
}

/** What a file without a test that ran gives. */
const NOTHING: FileTold = { outcomes: {}, seconds: 0 };
/** The longest a run may take on the unbroken tool. */
const UNBROKEN_LIMIT_S = 1800;
/** The longest one of its tests may take there, which is long, as nothing should be stuck. */
const UNBROKEN_TEST_MS = 120_000;

/** How many test files one run holds here. A run that has trouble costs each of them a run of its own. */
const TOGETHER = 8;

/** The runs of `files` without a bug, with the folder where the tool notes which bugs they reach. */
function unbroken(files: readonly string[], skip: readonly string[], reach?: string): Run {
	const env = { [TEST_TIMEOUT]: String(UNBROKEN_TEST_MS) };
	return { files, skip, env, stopAtFailure: false, ...(reach === undefined ? {} : { reach }) };
}

/** Does `work` for a few files at a time, side by side in the lanes. */
async function inParts(
	lanes: readonly Lane[],
	files: readonly string[],
	work: (lane: Lane, files: readonly string[]) => Promise<void>,
): Promise<void> {
	const parts = Array.from({ length: Math.ceil(files.length / TOGETHER) }, (_, index) =>
		files.slice(index * TOGETHER, (index + 1) * TOGETHER),
	);
	await inLanes(lanes, parts, work);
}

function named({ outcomes }: FileTold, outcome: string): string[] {
	return Object.keys(outcomes).filter((test) => outcomes[test] === outcome);
}

/** What one file gives in a run of its own, or in a second one when something took too long, as this machine may have been busy. */
async function alone(lane: Lane, file: string): Promise<FileTold> {
	const run = unbroken([file], []);
	const first = await lane.run(run, UNBROKEN_LIMIT_S);
	const isBusy = first.late || first.fault !== undefined;
	const told = isBusy ? await lane.run(run, UNBROKEN_LIMIT_S) : first;
	if (told.fault !== undefined) throw new Error(`${file} did not run: ${told.fault}`);
	if (told.failure?.test === "") console.log(`  ${file} does not load: ${told.failure.message}`);
	return told.files[file] ?? NOTHING;
}

/**
 * Every file's result on the tool as its author wrote it. A test that fails counts as failing; when
 * a file does not load, a test takes too long or the process ends, which can touch the other files
 * of the run, each runs alone.
 */
async function asWritten(
	files: readonly string[],
	lanes: readonly Lane[],
): Promise<Map<string, FileTold>> {
	const found = new Map<string, FileTold>();
	await inParts(lanes, files, async (lane, part) => {
		const told = await lane.run(unbroken(part, []), UNBROKEN_LIMIT_S);
		const isWhole = !told.late && told.fault === undefined && told.failure?.test !== "";
		for (const file of part) {
			found.set(file, isWhole ? (told.files[file] ?? NOTHING) : await alone(lane, file));
		}
	});
	return found;
}

/** The numbers of the bugs whose switch the tool passed during `file`. */
function reachedIn(reach: string, file: string): number[] {
	const path = reachFile(reach, file);
	const noted = existsSync(path) ? readFileSync(path, "utf8").split("\n") : [];
	return [...new Set(noted.filter((id) => id !== "").map(Number))].sort((a, b) => a - b);
}

/**
 * Runs the files' passing tests on the copy with every bug behind its switch and none on. They must
 * all pass again: otherwise the switches themselves change the tool and nothing after this counts.
 * A file with a test that does not has two more tries, alone.
 */
async function withSwitches(
	lane: Lane,
	files: readonly string[],
	before: ReadonlyMap<string, FileTold>,
	reach: string,
): Promise<TestFile[]> {
	const tests = (file: string, outcome: string) => named(before.get(file) ?? NOTHING, outcome);
	const skip = files.flatMap((file) => tests(file, "failed"));
	const together = await lane.run(unbroken(files, skip, reach), UNBROKEN_LIMIT_S);
	const found: TestFile[] = [];
	for (const file of files) {
		const [passing, failing] = [tests(file, "passed"), tests(file, "failed")];
		let told = together;
		const lost = () => passing.filter((test) => told.files[file]?.outcomes[test] !== "passed");
		for (let tries = 0; tries < 2 && lost().length > 0; tries++) {
			told = await lane.run(unbroken([file], failing, reach), UNBROKEN_LIMIT_S);
		}
		if (lost().length > 0) {
			const why = told.failure?.message ?? told.fault ?? "";
			throw new Error(
				`With no bug on, the switches alone fail ${lost().join(", ")} (${file}): ${why}`,
			);
		}
		const seconds = told.files[file]?.seconds ?? 0;
		found.push({ file, passing, failing, seconds, reaches: reachedIn(reach, file) });
	}
	return found;
}

export async function prepare(setup: Setup): Promise<Prepared> {
	const { project, source, place, backend, lanes } = setup;
	console.log(`Making a work tree with ${project.tool} at ${source.commit.slice(0, 12)}`);
	// Only a preparation that was cut short leaves one behind. Its packages are links, so the
	// packages themselves stay.
	rmSync(place.tree, { recursive: true, force: true });
	makeTree(place, source);
	writeSettings(place.tree, project.id, join(place.state, "settings.json"));
	await backend.build(place);
	console.log(`Running ${setup.files.length} test files on the tool as written`);
	const before = await asWritten(setup.files, lanes);
	const usable = setup.files.filter(
		(file) => named(before.get(file) ?? NOTHING, "passed").length > 0,
	);

	placeTool(place, source);
	const mutants = await backend.instrument(place);
	console.log(
		`Put ${mutants.length} bugs behind switches; running ${usable.length} test files with none on`,
	);
	for (const file of usable) rmSync(reachFile(place.state, file), { force: true });
	const files: TestFile[] = [];
	await inParts(lanes, usable, async (lane, part) => {
		files.push(...(await withSwitches(lane, part, before, place.state)));
	});
	files.sort((a, b) => (a.file < b.file ? -1 : 1));
	const unusable = [...before].filter(([, told]) => named(told, "passed").length === 0);
	for (const [file, told] of unusable) {
		files.push({ file, passing: [], failing: named(told, "failed"), seconds: 0, reaches: [] });
	}
	return { mutants, files };
}

export function save(path: string, prepared: Prepared): void {
	writeFileSync(path, JSON.stringify(prepared));
}

export function load(path: string): Prepared {
	return JSON.parse(readFileSync(path, "utf8")) as Prepared;
}
