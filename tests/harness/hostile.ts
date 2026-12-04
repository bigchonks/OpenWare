import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { parse } from "yaml";
import { NEW_SESSION } from "./headless-protocol.ts";
import { fixture, type OwnSession, ownSession, ROOT } from "./validation.ts";

// The bad-input tests: one per command of the project's spec. Each gives the command arguments no
// careful caller would send, one case after another, and has one of three outcomes:
//   passed   the tool answered every case promptly, with a result or a problem, and still works
//   failed   a case got no answer at all, or the tool's process ended; the test names the case
//   skipped  every case was answered, but one only after a long wait
// The wait that fails is three times the wait that skips, so a busy machine turns no pass into a
// failure. A test that passes on the base has to not fail on a change, as every validation test:
// a command arrives handling bad input, and one that learns to keeps doing so. A command the
// build does not implement rejects as unknown, so its test passes.
//
// The tool runs in a process of its own (ownSession in validation.ts), so a command that never
// returns costs its own test and no other.

interface SpecArg {
	default?: unknown;
	min?: number;
	max?: number;
	options?: string[];
}

export interface SpecCommand {
	id: string;
	args?: Record<string, string | SpecArg>;
}

interface Step {
	command: string;
	args?: Record<string, unknown>;
}

interface Spec {
	features: { commands?: SpecCommand[] }[];
	ui_check?: { open?: string[]; setup?: Step[] };
}

/** How long a tool has to answer one case before its test fails, and how long an answer may take
 * before its test no longer passes. A command given a file or a selection of a second or two
 * answers in a small part of either, whatever it is asked. */
const ANSWER_MS = 60_000;
const PROMPT_MS = 20_000;

/** The most cases one command is given, so the tests of a tool with hundreds of commands take a
 * minute or two. Each argument gets the values that find the most first. */
const MOST_CASES = 12;

/** A command no tool has, to ask whether the session still answers. */
const PROBE = "openware.still-answering";

const LONG_TEXT = "x".repeat(10_000);

/** Values no careful caller sends, whatever the argument is for, those that find the most first:
 * a number far too large, nothing, a negative number, and the wrong kinds of value. */
const HOSTILE: unknown[] = [1e9, null, -1, "", 0, {}, [], 1e308, true, LONG_TEXT];

/** A value written out for a failure message, shortened. */
function shown(value: unknown): string {
	const text = JSON.stringify(value) ?? String(value);
	return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}

function settings(arg: string | SpecArg): SpecArg {
	return typeof arg === "string" ? {} : arg;
}

/** The arguments the spec gives a default: what the command's dialog opens with. */
function defaults(command: SpecCommand): Record<string, unknown> {
	const given = Object.entries(command.args ?? {}).flatMap(([name, arg]) => {
		const value = settings(arg).default;
		return value === undefined ? [] : [[name, value] as const];
	});
	return Object.fromEntries(given);
}

/** The values one argument is given: the hostile ones, with those just outside its range and an
 * option it does not have after the first few. */
function values(arg: string | SpecArg): unknown[] {
	const { min, max, options } = settings(arg);
	const outside = [
		...(min === undefined ? [] : [min - 1]),
		...(max === undefined ? [] : [max + 1]),
		...(options === undefined ? [] : ["not one of the options"]),
	];
	return [...HOSTILE.slice(0, 3), ...outside, ...HOSTILE.slice(3)];
}

/** The cases of one command, the same ones in the same order on every run: no arguments at all,
 * an argument it does not have, then each argument given its first value, each its second and so
 * on, the others left at their defaults, up to MOST_CASES. */
export function cases(command: SpecCommand): Record<string, unknown>[] {
	const usual = defaults(command);
	const args = Object.entries(command.args ?? {}).map(
		([name, arg]) => [name, values(arg)] as const,
	);
	const rounds = Math.max(0, ...args.map(([, given]) => given.length));
	const each = Array.from({ length: rounds }, (_, round) =>
		args.flatMap(([name, given]) =>
			round < given.length ? [{ ...usual, [name]: given[round] }] : [],
		),
	).flat();
	return [{}, { "not an argument": LONG_TEXT }, ...each].slice(0, MOST_CASES);
}

/** The problem `action` meets, or undefined when it resolves. */
async function problem(action: () => Promise<unknown>): Promise<string | undefined> {
	let timer: NodeJS.Timeout | undefined;
	const late = new Promise<string>((resolve) => {
		timer = setTimeout(() => resolve(`no answer within ${ANSWER_MS / 1000} seconds`), ANSWER_MS);
	});
	const settled = action().then(
		() => undefined,
		(error: unknown) => (error instanceof Error ? error.message : String(error)),
	);
	try {
		return await Promise.race([settled, late]);
	} finally {
		clearTimeout(timer);
	}
}

function spec(): Spec {
	const project = process.env.OPENWARE_PROJECT ?? "";
	return parse(readFileSync(join(ROOT, "product/spec", `${project}.yaml`), "utf8")) as Spec;
}

type Start = Spec["ui_check"];

/** A process with the tool in it, and how the tool gets a new document. */
class Host {
	private used = false;
	private current: OwnSession<unknown>;

	private constructor(session: OwnSession<unknown>) {
		this.current = session;
	}

	static async start(): Promise<Host> {
		return new Host(await ownSession());
	}

	get tool(): OwnSession<unknown> {
		return this.current;
	}

	/** A new session in the state the spec's interface check starts from: its files open and its
	 * setup commands run, as far as this build implements them. A browser tool's process makes
	 * a new session; a native tool's is replaced, as its binary holds one session. */
	async renew(start: Start): Promise<void> {
		if (this.used && process.env.OPENWARE_HEADLESS) {
			this.current.close();
			this.current = await ownSession();
		} else if (this.used) {
			await this.current.run(NEW_SESSION);
		}
		this.used = true;
		const files = (start?.open ?? []).map(fixture);
		if (files.length > 0) await this.current.open(files);
		for (const step of start?.setup ?? []) {
			await problem(() => this.current.run(step.command, step.args));
		}
	}

	end(): void {
		this.current.close();
	}
}

/** The processes no test is using, kept for the next test: starting one costs a browser tool a
 * second. */
const idle: Host[] = [];

interface Answer {
	args: Record<string, unknown>;
	/** The problem the tool answered with, or undefined for a result. */
	problem: string | undefined;
	ms: number;
}

/** Gives `command` its cases and expects an answer to each, and a tool that still works. Returns
 * the slowest answer. */
async function expectAnswers(host: Host, command: SpecCommand, start: Start): Promise<Answer> {
	await host.renew(start);
	const unknown = await problem(() => host.tool.run(PROBE));
	const document = JSON.stringify(host.tool.state());
	const given: Answer[] = [];
	const what = (answer?: Answer) => `${command.id} given ${shown(answer?.args)}`;
	for (const args of cases(command)) {
		const before = Date.now();
		const met = await problem(() => host.tool.run(command.id, args));
		const answer = { args, problem: met, ms: Date.now() - before };
		given.push(answer);
		expect(met ?? "", what(answer)).not.toMatch(/^no answer within/);
		// A case that changed the document gives way to a new session, so every case starts
		// from the same document and none makes the next one slower.
		if (met === undefined && JSON.stringify(host.tool.state()) !== document) {
			await host.renew(start);
		}
	}
	// A process that has ended answers every request with why it ended, so the case that ended
	// it is the first one answered that way.
	const after = await problem(() => host.tool.run(PROBE));
	const ended = given.find((answer) => answer.problem === after) ?? given.at(-1);
	expect(after, `${what(ended)} left the tool not answering`).toBe(unknown);
	return given.reduce((slowest, answer) => (answer.ms > slowest.ms ? answer : slowest));
}

/** Declares the project's bad-input tests. */
export function hostileTests(): void {
	const { features, ui_check: start } = spec();
	const commands = features.flatMap((feature) => feature.commands ?? []);
	afterAll(() => {
		for (const host of idle.splice(0)) host.end();
	});
	for (const command of commands) {
		// A limit no build meets by answering: the cases stop at the first one left unanswered.
		const timeout = (cases(command).length + 2) * ANSWER_MS;
		test.concurrent(`${command.id} takes bad input`, { timeout }, async ({ skip }) => {
			const host = idle.pop() ?? (await Host.start());
			let slowest: Answer;
			try {
				slowest = await expectAnswers(host, command, start);
			} catch (error) {
				// A tool that failed a case may be stuck in it: its process is not used again.
				host.end();
				throw error;
			}
			idle.push(host);
			if (slowest.ms > PROMPT_MS) {
				skip(`${command.id} given ${shown(slowest.args)} took ${slowest.ms} ms to answer`);
			}
		});
	}
}

/** The spec's commands with these ids. An id the spec does not have is the test's own mistake. */
function named(ids: readonly string[]): SpecCommand[] {
	const commands = spec().features.flatMap((feature) => feature.commands ?? []);
	return ids.map((id) => {
		const command = commands.find((candidate) => candidate.id === id);
		if (command === undefined) throw new Error(`${id} is not a command of the spec`);
		return command;
	});
}

/** The time limit of a test made with `commandsTakeBadInput`, which no build meets by answering. */
export function badInputLimit(ids: readonly string[]): number {
	return named(ids).reduce((sum, command) => sum + (cases(command).length + 2) * ANSWER_MS, 0);
}

/**
 * The test of a bug that names commands which fail their bad-input tests: it gives each of them
 * its cases, as its own bad-input test does, and passes when every one is answered promptly and
 * the tool still works. A slow answer, which only skips a command's own test, fails this one.
 */
export function commandsTakeBadInput(ids: readonly string[]): () => Promise<void> {
	return async () => {
		const start = spec().ui_check;
		for (const command of named(ids)) {
			const host = await Host.start();
			try {
				const slowest = await expectAnswers(host, command, start);
				const what = `${command.id} given ${shown(slowest.args)} took ${slowest.ms} ms to answer`;
				expect(slowest.ms, what).toBeLessThanOrEqual(PROMPT_MS);
			} finally {
				host.end();
			}
		}
	};
}
