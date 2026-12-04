import { readFileSync } from "node:fs";
import { type Catalog, describe, list } from "./catalog.ts";
import type { AgentSession } from "./session.ts";

// The command line: list and describe commands, run some, or run a list of steps. The same modes
// and the same words as openware_native::agent gives a native tool (docs/agents.md).

/** Where a mode reads its input and writes what it has to say. */
export interface Io {
	/** Everything on standard input, read when a mode asks for it. */
	input: () => Promise<string>;
	/** Each line of standard input as it arrives, for a mode that answers as it goes. */
	lines: () => AsyncIterable<string>;
	output: (line: string) => void;
	errors: (line: string) => void;
}

export function usage(name: string): string {
	return `${name} commands [WORD...]       lists the commands, those with every word in their id or summary
${name} describe COMMAND...      a command's arguments and result
${name} run [--open FILE]... [--save FILE] [--option NAME=VALUE]... COMMAND [NAME=VALUE]... [COMMAND ...]
                                opens the files, runs the commands in order, prints each result as
                                JSON and saves; a NAME=VALUE belongs to the command before it
${name} batch [FILE]             runs steps given as a JSON list, from FILE or standard input:
                                {"open": [FILE...]}  {"run": COMMAND, "args": {...}}
                                {"state": true} or {"state": [KEY...]}  {"save": FILE, "options": {...}}
                                and prints one line of JSON for each: {"ok": true, "result": ...}
${name} mcp [--dir FOLDER]...    serves the Model Context Protocol on standard input and output;
                                files are read and written in the current folder and each FOLDER
${name} version                  the tool's version
A VALUE is read as JSON when it is JSON, such as 6, true or [0, 1], and as text otherwise.
An argument named files is a list of paths: files='["a.wav", "b.wav"]'.`;
}

/** `NAME=VALUE` as a name and a value: JSON when the value is JSON, text otherwise. */
function pair(given: string): [string, unknown] {
	const at = given.indexOf("=");
	if (at < 0) throw new Error(`${given} is not NAME=VALUE`);
	const value = given.slice(at + 1);
	try {
		return [given.slice(0, at), JSON.parse(value)];
	} catch {
		return [given.slice(0, at), value];
	}
}

/** What `run` was asked: the files to open, the commands with their arguments in order, and where to save. */
interface Asked {
	open: string[];
	save: string | undefined;
	options: Record<string, unknown>;
	commands: [string, Record<string, unknown>][];
}

function asked(args: readonly string[]): Asked {
	const found: Asked = { open: [], save: undefined, options: {}, commands: [] };
	const rest = [...args];
	const value = (flag: string): string => {
		const next = rest.shift();
		if (next === undefined) throw new Error(`${flag} needs a value`);
		return next;
	};
	for (let arg = rest.shift(); arg !== undefined; arg = rest.shift()) {
		if (arg === "--open") found.open.push(value(arg));
		else if (arg === "--save") found.save = value(arg);
		else if (arg === "--option")
			Object.assign(found.options, Object.fromEntries([pair(value(arg))]));
		// NAME=VALUE is an argument of the command before it; anything else is a command.
		else if (arg.includes("=")) {
			const last = found.commands.at(-1);
			if (last === undefined) throw new Error(`${arg} comes before any command`);
			const [name, given] = pair(arg);
			last[1][name] = given;
		} else found.commands.push([arg, {}]);
	}
	return found;
}

export async function run(session: AgentSession, args: readonly string[], io: Io): Promise<void> {
	const found = asked(args);
	if (found.commands.length === 0) throw new Error("run needs a command; `commands` lists them");
	if (found.open.length > 0) await session.open(found.open);
	for (const [command, given] of found.commands) {
		const result = await session.run(command, given);
		if (result !== null) io.output(JSON.stringify(result));
	}
	if (found.save !== undefined) await session.save(found.save, found.options);
}

/** The part of the state `path` leads to: each key an object's member or a list's index. */
export function part(state: unknown, path: unknown): unknown {
	const keys = Array.isArray(path) ? (path as unknown[]) : [];
	return keys.reduce((at: unknown, key) => {
		const found =
			at !== null && typeof at === "object" && (typeof key === "string" || typeof key === "number")
				? (at as Record<string | number, unknown>)[key]
				: undefined;
		if (found === undefined) throw new Error(`The state has nothing at ${JSON.stringify(key)}`);
		return found;
	}, state);
}

type Step = Record<string, unknown>;

/** One step of a batch: the one of open, run, state and save that it names. */
export async function step(session: AgentSession, one: Step): Promise<unknown> {
	if ("open" in one) return session.open(one.open);
	if ("run" in one) {
		if (typeof one.run !== "string") throw new Error("run names a command, as text");
		return session.run(one.run, one.args);
	}
	if ("state" in one) return part(session.state(), one.state);
	if ("save" in one) {
		if (typeof one.save !== "string") throw new Error("save names a file, as text");
		return session.save(one.save, one.options);
	}
	throw new Error("A step is one of open, run, state and save");
}

const message = (error: unknown): string =>
	error instanceof Error ? error.message : String(error);

/** Runs the steps and prints a line for each. It stops at the first step that meets a problem. */
export async function batch(session: AgentSession, args: readonly string[], io: Io): Promise<void> {
	const text = args[0] === undefined ? await io.input() : readFileSync(args[0], "utf8");
	let steps: unknown;
	try {
		steps = JSON.parse(text);
	} catch (error) {
		throw new Error(`The steps are not JSON: ${message(error)}`);
	}
	if (!Array.isArray(steps)) throw new Error("The steps are a JSON list");
	for (const one of steps as Step[]) {
		try {
			io.output(JSON.stringify({ ok: true, result: (await step(session, one)) ?? null }));
		} catch (error) {
			io.output(JSON.stringify({ ok: false, problem: message(error) }));
			throw new Error(`Stopped at the step ${JSON.stringify(one)}`);
		}
	}
}

export function commands(
	catalog: Catalog,
	session: AgentSession,
	words: readonly string[],
	io: Io,
): void {
	io.output(list(catalog, session.commands(), words.join(" ")));
}

export function describeAll(catalog: Catalog, ids: readonly string[], io: Io): void {
	if (ids.length === 0) throw new Error("describe needs a command; `commands` lists them");
	for (const id of ids) {
		const text = describe(catalog, id);
		if (text === undefined) throw new Error(`${id} is not a command; \`commands\` lists them`);
		io.output(text);
	}
}
