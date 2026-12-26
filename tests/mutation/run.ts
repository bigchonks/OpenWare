// Measures how good the validation tests of a project are: it puts one small bug at a time into a
// working tool and sees whether a validation test that passes on the unbroken tool then fails. A
// bug that no test notices, a survivor, marks behaviour a miner could break and still be paid for.
// The owner runs it on demand; it is no part of a submission's check (docs/validation.md).
import {
	appendFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	writeFileSync,
} from "node:fs";
import { setPriority } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { DEFAULT_SEED } from "../harness/seed.ts";
import type { Place } from "./backend.ts";
import { browser } from "./browser.ts";
import { inLanes, Lane } from "./lanes.ts";
import { native } from "./native.ts";
import { load, type Prepared, prepare, save } from "./prepare.ts";
import { loadProject, type Project, partOf, testFiles } from "./project.ts";
import { markdown, reportOf } from "./report.ts";
import { shardOf, spread } from "./sample.ts";
import { commitOf, ROOT, type Source, temporary } from "./tree.ts";
import { type Result, tried } from "./trial.ts";

const USAGE = `Usage: node tests/mutation/run.ts --project <id> --tools <git repository> --work <folder> [options]

  --project <id>       A project of product/projects.yaml
  --tools <path>       The git repository with the tool to put bugs into
  --ref <name>         The branch or commit of it (default: staging)
  --work <folder>      Where everything is written: the work tree, results.jsonl, report.json and
                       report.md. A new or empty folder on the same disk, outside the repository
  --sample <number>    How many bugs to try, spread evenly over the features (default: 100)
  --seed <text>        Picks another sample (default: ${DEFAULT_SEED})
  --shard <i/n>        Tries only part i of n of the sample. Start the others with --resume, on the
                       same folder, once the first has made the work tree
  --resume             Goes on in a folder an earlier run used, with the bugs it has not tried
  --workers <number>   How many test files run side by side (default: 2)
  --bad-input          Also uses the bad-input tests, which are slow`;

interface Options {
	project: string;
	tools: string;
	ref: string;
	work: string;
	sample: number;
	seed: string;
	shard: [number, number];
	resume: boolean;
	workers: number;
	badInput: boolean;
}

function whole(text: string, name: string): number {
	const value = Number(text);
	if (!Number.isInteger(value) || value < 1) throw new Error(`${name} takes a whole number from 1`);
	return value;
}

function options(): Options {
	const { values } = parseArgs({
		options: {
			project: { type: "string" },
			tools: { type: "string" },
			ref: { type: "string", default: "staging" },
			work: { type: "string" },
			sample: { type: "string", default: "100" },
			seed: { type: "string", default: DEFAULT_SEED },
			shard: { type: "string", default: "1/1" },
			resume: { type: "boolean", default: false },
			workers: { type: "string", default: "2" },
			"bad-input": { type: "boolean", default: false },
		},
	});
	const { project, tools, work } = values;
	if (project === undefined || tools === undefined || work === undefined) throw new Error(USAGE);
	const [index = 0, count = 0] = values.shard.split("/").map((part) => whole(part, "--shard"));
	if (index > count) throw new Error("--shard takes i/n, such as 1/2");
	return {
		project,
		tools: resolve(tools),
		ref: values.ref,
		work: resolve(work),
		sample: whole(values.sample, "--sample"),
		seed: values.seed,
		shard: [index, count],
		resume: values.resume,
		workers: whole(values.workers, "--workers"),
		badInput: values["bad-input"],
	};
}

/** What a work folder is for, in its run.json, so a run is not resumed with another tool's results. */
interface Subject {
	project: string;
	repository: string;
	commit: string;
	badInput: boolean;
	/** The process that makes the work tree. */
	pid: number;
}

function isRunning(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

/** Takes a new work folder, or one an earlier run of the same tool and tests left. */
function claimed(given: Options, source: Source): string {
	mkdirSync(given.work, { recursive: true });
	const work = realpathSync(given.work);
	if (`${work}/`.startsWith(`${ROOT}/`)) throw new Error("--work has to be outside the repository");
	const file = join(work, "run.json");
	const { project, badInput } = given;
	const subject: Subject = { project, ...source, badInput, pid: process.pid };
	if (!existsSync(file)) {
		if (readdirSync(work).length > 0) throw new Error(`${work} has other files in it`);
		writeFileSync(file, JSON.stringify(subject));
		return work;
	}
	if (!given.resume)
		throw new Error(`${work} has an earlier run: add --resume, or give another folder`);
	const earlier = JSON.parse(readFileSync(file, "utf8")) as Subject;
	const same = (["project", "commit", "badInput"] as const).every(
		(key) => earlier[key] === subject[key],
	);
	if (!same)
		throw new Error(
			`${work} has a run of ${earlier.project} at ${earlier.commit}; give another folder`,
		);
	if (!existsSync(join(work, "prepared.json"))) {
		if (isRunning(earlier.pid))
			throw new Error(`Process ${earlier.pid} is still making the work tree`);
		writeFileSync(file, JSON.stringify(subject));
	}
	return work;
}

/** The results so far. A bug whose test process ended by itself is tried again. */
function resultsIn(file: string): Result[] {
	if (!existsSync(file)) return [];
	const lines = readFileSync(file, "utf8").split("\n");
	const results = lines.filter((line) => line !== "").map((line) => JSON.parse(line) as Result);
	return [...new Map(results.map((result) => [result.id, result])).values()];
}

function chosen(given: Options, prepared: Prepared, project: Project) {
	const reached = new Set(prepared.files.flatMap((file) => file.reaches));
	const able = prepared.mutants.filter(({ id }) => reached.has(id));
	const sample = spread(able, ({ file }) => partOf(project, file), given.seed).slice(
		0,
		given.sample,
	);
	console.log(
		`${prepared.mutants.length} possible bugs, ${able.length} of them reached by a test; trying ${sample.length} and leaving out ${able.length - sample.length}`,
	);
	return shardOf(sample, ...given.shard);
}

function placeIn(work: string, tool: string): Place {
	return { tree: join(work, "tree"), state: join(work, "state"), tool };
}

async function main(): Promise<void> {
	const given = options();
	const project = loadProject(ROOT, given.project);
	const backend = project.native ? native : browser;
	const source = { repository: given.tools, commit: commitOf(given.tools, given.ref) };
	const work = claimed(given, source);
	const place = placeIn(work, project.tool);
	const env = {
		...backend.environment(place),
		OPENWARE_PROJECT: project.id,
		OPENWARE_TOOL: project.tool.replace(/^tools\//, ""),
		OPENWARE_SETTINGS: join(place.state, "settings.json"),
		NODE_COMPILE_CACHE: join(place.state, "compiled"),
		TMPDIR: temporary(place),
	};
	const lanes = Array.from(
		{ length: given.workers },
		(_, index) => new Lane(place.tree, env, join(work, `tests-${process.pid}-${index + 1}.log`)),
	);
	const stop = () => {
		for (const lane of lanes) lane.close();
	};
	process.on("exit", stop);
	for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit(1));

	const ready = join(work, "prepared.json");
	if (!existsSync(ready)) {
		save(
			ready,
			await prepare({
				project,
				source,
				place,
				backend,
				lanes,
				files: testFiles(ROOT, project, given.badInput),
			}),
		);
		// The lanes have the unchanged test files in memory; new ones start from what is there now.
		stop();
	}
	const prepared = load(ready);
	const log = join(work, "results.jsonl");
	const done = new Set(
		resultsIn(log)
			.filter(({ status }) => status !== "not run")
			.map(({ id }) => id),
	);
	const waiting = chosen(given, prepared, project).filter(({ id }) => !done.has(id));
	let count = 0;
	await inLanes(lanes, waiting, async (lane, mutant) => {
		const result = await tried(lane, mutant, prepared.files);
		appendFileSync(log, `${JSON.stringify(result)}\n`);
		count += 1;
		const where = `${mutant.file}:${mutant.line}`;
		console.log(
			`${count}/${waiting.length} ${result.status}: ${where}, ${mutant.kind} (${result.ran.length} files, ${result.seconds} s)`,
		);
	});

	const about = {
		project: project.id,
		...source,
		seed: given.seed,
		partOf: (file: string) => partOf(project, file),
	};
	const report = reportOf(about, prepared, resultsIn(log));
	writeFileSync(join(work, "report.json"), `${JSON.stringify(report, null, "\t")}\n`);
	writeFileSync(join(work, "report.md"), markdown(report));
	const { caught, tried: all, survived } = report.total;
	console.log(`${caught} of ${all} caught, ${survived} survived: ${join(work, "report.md")}`);
}

// This machine has other work, which goes first.
setPriority(10);
try {
	await main();
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
}
process.exit();
