import { afterAll, expect, test } from "vitest";
import {
	ANSWER_MS,
	Host,
	NO_ANSWER,
	PROBE,
	PROMPT_MS,
	problem,
	type SpecCommand,
	type Start,
	spec,
	specCommands,
} from "./answers.ts";

export type { SpecCommand };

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

/** The most cases one command is given, so the tests of a tool with hundreds of commands take a
 * minute or two. Each argument gets the values that find the most first. */
const MOST_CASES = 12;

const LONG_TEXT = "x".repeat(10_000);

/** Values no careful caller sends, whatever the argument is for, those that find the most first:
 * a number far too large, nothing, a negative number, and the wrong kinds of value. */
const HOSTILE: unknown[] = [1e9, null, -1, "", 0, {}, [], 1e308, true, LONG_TEXT];

/** A value written out for a failure message, shortened. */
function shown(value: unknown): string {
	const text = JSON.stringify(value) ?? String(value);
	return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}

type SpecArg = NonNullable<SpecCommand["args"]>[string];

function settings(arg: SpecArg): Exclude<SpecArg, string> {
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
function values(arg: SpecArg): unknown[] {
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
		expect(met, what(answer)).not.toBe(NO_ANSWER);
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

/** The commands to test: those named in OPENWARE_BAD_INPUT, separated by commas, or all of them
 * when it is not set. The rest count as skipped, which fails no change. */
function chosen(): (id: string) => boolean {
	const named = process.env.OPENWARE_BAD_INPUT;
	if (named === undefined) return () => true;
	const ids = new Set(named.split(","));
	return (id) => ids.has(id);
}

/** Declares the project's bad-input tests. */
export function hostileTests(): void {
	const start = spec().ui_check;
	const isChosen = chosen();
	afterAll(() => {
		for (const host of idle.splice(0)) host.end();
	});
	for (const command of specCommands()) {
		if (!isChosen(command.id)) {
			test.skip(`${command.id} takes bad input`);
			continue;
		}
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
	const commands = specCommands();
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
