import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { NEW_SESSION } from "./headless-protocol.ts";
import { fixture, type OwnSession, ownSession, ROOT } from "./validation.ts";

// What the tests that give a tool bad input share (hostile.ts, damaged.ts): how long an answer may
// take, the process the tool runs in, and what the spec says about commands and the state to
// start from.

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
export const ANSWER_MS = 60_000;
export const PROMPT_MS = 20_000;

/** The problem of an action that got no answer. */
export const NO_ANSWER = `no answer within ${ANSWER_MS / 1000} seconds`;

/** A command no tool has, to ask whether the session still answers. */
export const PROBE = "openware.still-answering";

/** The problem `action` meets, or undefined when it resolves. */
export async function problem(action: () => Promise<unknown>): Promise<string | undefined> {
	let timer: NodeJS.Timeout | undefined;
	const late = new Promise<string>((resolve) => {
		timer = setTimeout(() => resolve(NO_ANSWER), ANSWER_MS);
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

let found: Spec | undefined;

/** The project's spec, read once: a long one takes half a second. */
export function spec(): Spec {
	const path = join(ROOT, "product/spec", `${process.env.OPENWARE_PROJECT ?? ""}.yaml`);
	found ??= parse(readFileSync(path, "utf8")) as Spec;
	return found;
}

/** The commands of the project's spec. */
export function specCommands(): SpecCommand[] {
	return spec().features.flatMap((feature) => feature.commands ?? []);
}

/** The state a test starts from: files open and commands run. */
export type Start = Spec["ui_check"];

/** A process with the tool in it, and how the tool gets a new document. */
export class Host {
	private used = false;
	private current: OwnSession<unknown>;
	private readonly memory: number | undefined;

	private constructor(session: OwnSession<unknown>, memory: number | undefined) {
		this.current = session;
		this.memory = memory;
	}

	/** Starts the process, with at most `memory` megabytes for it when given (ownSession). */
	static async start(memory?: number): Promise<Host> {
		return new Host(await ownSession(memory), memory);
	}

	get tool(): OwnSession<unknown> {
		return this.current;
	}

	/** A new session in the state `start` says, such as the one the spec's interface check starts
	 * from: its files open and its setup commands run, as far as this build implements them. A
	 * browser tool's process makes a new session; a native tool's is replaced, as its binary
	 * holds one session. */
	async renew(start: Start): Promise<void> {
		if (this.used && process.env.OPENWARE_HEADLESS) {
			this.current.close();
			this.current = await ownSession(this.memory);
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
