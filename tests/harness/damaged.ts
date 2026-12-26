import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { afterAll, expect, test } from "vitest";
import type { HeadlessFile } from "../../packages/tool-sdk/src/headless/index.ts";
import {
	ANSWER_MS,
	Host,
	NO_ANSWER,
	PROBE,
	PROMPT_MS,
	problem,
	type Start,
	spec,
	specCommands,
} from "./answers.ts";
import { type Damage, damaged } from "./damage.ts";
import { random, seed } from "./seed.ts";
import { fixture, type OwnSession, ROOT } from "./validation.ts";

// The damaged-file tests: people open broken files, and a tool has to answer with a result or a
// problem and keep working. Each test takes one fixture and one way into the tool, gives the tool
// damaged copies of the file (damage.ts), and has one of three outcomes:
//   passed   the tool answered every copy promptly and still works
//   failed   a copy got no answer, the tool's process ended, as it also does past its memory limit,
//            a copy the tool refused changed the open document, or the tool no longer takes the
//            undamaged file; the test names the copy
//   skipped  a copy was answered, but only after a long wait, which ends the test. Or the test says
//            nothing about damaged files: the tool does not start with a good file open, as one
//            nobody has built yet does not, or the computer ended its process
// A copy the tool opens is also saved, which reads everything the tool made of it.
//
// These are no validation tests. The owner's winner check runs them on staging and on the winner
// (local/winner.py), with the public seed, so a miner can run beforehand exactly what it runs; the
// full test runs them with a seed of its own. Settings beside those of validation.ts:
// OPENWARE_SEED           the seed of the damage (seed.ts)
// OPENWARE_WORKERS        how many tools run at once (default 2)
// OPENWARE_DAMAGED_FILES  a folder to keep each file that fails a test in, for a look

/** One way a file gets into a tool. */
export interface Way {
	/** The command that takes the file, or `open`, the session's own. */
	readonly command: string;
	/** Its arguments beside the file. */
	readonly args?: Readonly<Record<string, unknown>>;
}

/** The damaged copies each test gives, which keeps a project's tests to a minute or two. */
const COPIES = 14;

/** The memory a tool may take, in megabytes: many times what the fixtures need, and little enough
 * that a small file that claims to be enormous cannot fill the computer. */
const MEMORY = 1536;

/** How the tool's process ends when the computer stops it, as it does when all its memory is in use.
 * A tool that meets its own limit ends another way. */
const STOPPED_FROM_OUTSIDE = "the headless binary exited with SIGKILL";

/** How the message starts of a tool that fails before it is given any copy. */
const NOT_STARTED = "the tool does not start with a good file open: ";

const WORKERS = Math.max(1, Number(process.env.OPENWARE_WORKERS ?? "2"));

/** Gives the tool `file` the way it goes in, as its user would choose it. */
async function give(tool: OwnSession<unknown>, way: Way, file: HeadlessFile): Promise<unknown> {
	if (way.command === "open") return await tool.open([file]);
	const command = specCommands().find(({ id }) => id === way.command);
	if (command === undefined) throw new Error(`${way.command} is not a command of the spec`);
	const chosen = "file" in (command.args ?? {}) ? { file } : { files: [file] };
	return await tool.run(way.command, { ...way.args, ...chosen });
}

/** The state each copy starts from: a good file open, and for a command what the interface check
 * sets up. */
function startOf(way: Way): Start {
	const start = spec().ui_check;
	return way.command === "open" ? { open: start?.open ?? [] } : start;
}

/** What a tool did with a copy, or with a good file after it. */
interface Answer {
	/** The problem it answered with, or undefined for a result. */
	readonly problem: string | undefined;
	readonly ms: number;
}

/** The tool's answer to `action`. Throws when it gives none, or its process ended. */
async function answer(host: Host, action: () => Promise<unknown>): Promise<Answer> {
	const before = Date.now();
	const met = await problem(action);
	if (met === NO_ANSWER) throw new Error(met);
	const { ended } = host.tool;
	// The start of what it wrote as it ended is enough, and leaves the harness's report the rest.
	if (ended !== undefined) throw new Error(`the tool stopped: ${ended.slice(0, 800)}`);
	return { problem: met, ms: Date.now() - before };
}

/** The tool's state without the problem it met last. */
function documentOf(tool: OwnSession<unknown>): string {
	return JSON.stringify({ ...(tool.state() as object), problem: null });
}

/** Gives the tool `copy` and the longest wait. A copy it refuses leaves the open document as it was;
 * one it takes is saved. */
async function takes(host: Host, way: Way, copy: HeadlessFile, start: Start): Promise<number> {
	const before = documentOf(host.tool);
	const taken = await answer(host, () => give(host.tool, way, copy));
	if (taken.problem !== undefined) {
		if (documentOf(host.tool) === before) return taken.ms;
		throw new Error(`refused, yet the open document changed: ${taken.problem}`);
	}
	const saved = await answer(host, () => host.tool.save());
	// The next copy starts from the good file again.
	await host.renew(start);
	return Math.max(taken.ms, saved.ms);
}

/** Expects the tool to take the undamaged file as it did at first, and to answer as before. */
async function stillWorks(host: Host, way: Way, good: HeadlessFile, first: string | undefined) {
	const again = await answer(host, () => give(host.tool, way, good));
	expect(again.problem, `after it, ${good.name} undamaged`).toBe(first);
}

/** What `start` gives: a tool's process, or its session with a good file open. */
async function started<T>(start: () => Promise<T>): Promise<T> {
	try {
		return await start();
	} catch (error) {
		throw new Error(`${NOT_STARTED}${error instanceof Error ? error.message : String(error)}`);
	}
}

interface Copy {
	readonly how: string;
	readonly file: HeadlessFile;
}

/** Gives the tool every copy of `good`, up to one it answers only after a long wait, and expects no
 * harm from any. Gives the longest wait and its copy. Ending at a slow copy keeps a tool that is
 * slow with each from using up the time of the whole run, which then says nothing. A failure's message starts with the copy that did the harm. */
async function expectNoHarm(host: Host, way: Way, good: HeadlessFile, copies: readonly Copy[]) {
	const start = startOf(way);
	await started(() => host.renew(start));
	const first = await answer(host, () => give(host.tool, way, good));
	await host.renew(start);
	const unknown = await problem(() => host.tool.run(PROBE));
	let slowest = { how: "", ms: 0 };
	for (const { how, file } of copies) {
		try {
			const ms = await takes(host, way, file, start);
			if (ms > slowest.ms) slowest = { how, ms };
			expect(await problem(() => host.tool.run(PROBE)), "after it, the tool").toBe(unknown);
			if (ms > PROMPT_MS) return slowest;
			if (file === copies.at(-1)?.file) await stillWorks(host, way, good, first.problem);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			throw new Error(`${good.name} ${how}: ${message}${kept(file, how)}`);
		}
	}
	return slowest;
}

/** Keeps `file` in the folder OPENWARE_DAMAGED_FILES names, and says where. */
function kept(file: HeadlessFile, how: string): string {
	const folder = process.env.OPENWARE_DAMAGED_FILES;
	if (!folder) return "";
	mkdirSync(folder, { recursive: true });
	const name = `${how.replace(/[^\w.-]+/g, "-").slice(0, 80)}-${file.name}`;
	writeFileSync(join(folder, name), file.bytes);
	return `\nThe damaged file is ${join(folder, name)}`;
}

/** A fixture of another type than `name`. */
function another(name: string, title: string): HeadlessFile {
	const folder = join(ROOT, "product/fixtures", process.env.OPENWARE_PROJECT ?? "");
	const others = readdirSync(folder, { withFileTypes: true })
		.filter((entry) => entry.isFile() && extname(entry.name) !== extname(name))
		.map((entry) => entry.name)
		.sort();
	return fixture(random(`${title} another`).pick(others));
}

function copiesOf(good: HeadlessFile, title: string): Copy[] {
	const made = damaged(good, another(good.name, title), random(title), COPIES);
	return made.map(({ how, bytes }, i) => {
		const which = `${how} (copy ${i + 1} of seed ${seed()})`;
		return { how: which, file: { name: good.name, bytes } };
	});
}

/** A time limit for `copies` damaged copies of a file, which no build meets by answering. */
export function damagedLimit(copies: number): number {
	return (2 * copies + 4) * ANSWER_MS;
}

/** The processes no test is using, and the tests waiting for one: a project's tests are in one file,
 * so this and not Vitest's workers is what keeps to OPENWARE_WORKERS tools at once. */
const idle: Host[] = [];
const waiting: (() => void)[] = [];
let running = 0;

async function withHost<T>(work: (host: Host) => Promise<T>): Promise<T> {
	if (running >= WORKERS) await new Promise<void>((resolve) => waiting.push(resolve));
	else running += 1;
	let host: Host | undefined;
	try {
		host = idle.pop() ?? (await started(() => Host.start(MEMORY)));
		const result = await work(host);
		idle.push(host);
		return result;
	} catch (error) {
		// The tool may be stuck in the copy that failed, so its process is not used again.
		host?.end();
		throw error;
	} finally {
		const next = waiting.shift();
		if (next === undefined) running -= 1;
		else next();
	}
}

/** Declares a test for each way and each of the fixtures it is given damaged copies of. */
export function damagedFileTests(ways: readonly (Way & { files: readonly string[] })[]): void {
	afterAll(() => {
		for (const host of idle.splice(0)) host.end();
	});
	const tests = ways.flatMap((way) => way.files.map((name) => ({ way, name })));
	// Each test's time holds its wait for the tests before it.
	const timeout = tests.length * damagedLimit(COPIES);
	for (const { way, name } of tests) {
		const into = way.command === "open" ? "" : ` in ${way.command}`;
		const title = `${name} damaged${into} takes no harm`;
		test.concurrent(title, { timeout }, async ({ skip }) => {
			const good = fixture(name);
			const slowest = await withHost((host) =>
				expectNoHarm(host, way, good, copiesOf(good, title)),
			).catch((error: Error) => {
				const said = [NOT_STARTED, STOPPED_FROM_OUTSIDE];
				if (said.some((text) => error.message.includes(text))) skip(error.message);
				throw error;
			});
			if (slowest.ms > PROMPT_MS) {
				skip(`${name} ${slowest.how} took ${slowest.ms} ms to answer`);
			}
		});
	}
}

/**
 * The test of a bug that names damaged files which stop the tool: it gives the tool, the way they go
 * in, the copies `make` makes of the fixture `name`, and passes when each is answered promptly and
 * does no harm. A slow answer, which only skips a damaged-file test, fails this one.
 */
export function takesDamagedFiles(
	way: Way,
	name: string,
	make: (good: Uint8Array) => readonly Damage[],
): () => Promise<void> {
	return async () => {
		const good = fixture(name);
		const copies = make(good.bytes).map(({ how, bytes }) => {
			return { how, file: { name: good.name, bytes } };
		});
		const host = await Host.start(MEMORY);
		try {
			const slowest = await expectNoHarm(host, way, good, copies);
			const what = `${name} ${slowest.how} took ${slowest.ms} ms to answer`;
			expect(slowest.ms, what).toBeLessThanOrEqual(PROMPT_MS);
		} finally {
			host.end();
		}
	};
}
