import { type HeadlessSession, SESSION_GLOBAL } from "../headless/index.ts";
import type { AnswerMessage, CallMessage } from "../protocol.ts";
import type { AppCall, AppFile } from "../types.ts";
import { MOST_LISTED, MOST_TEXT, part, shown } from "./answers.ts";
import {
	type Catalog,
	describeAll,
	fitted,
	helped,
	listed,
	offered,
	refusal,
	rewritten,
	saveText,
	searched,
} from "./catalog.ts";
import { changes, forgetReading, reading } from "./reading.ts";

/** The description of the app's commands, which the build puts beside its page (tool-build). */
export const CATALOG_FILE = "agent.json";

/** An app connects before it has made its session. */
const SESSION_WAIT_MS = 30_000;
const SESSION_LOOK_MS = 50;

/** The entries an outline names before it counts the rest. */
const OUTLINED = 60;

type AppCallPath = Extract<AppCall, { op: "state" }>["path"];

const problem = (error: unknown): string =>
	error instanceof Error ? error.message : String(error);

function tracked(): HeadlessSession | undefined {
	return (globalThis as Record<string, unknown>)[SESSION_GLOBAL] as HeadlessSession | undefined;
}

async function session(): Promise<HeadlessSession> {
	for (let waited = 0; waited < SESSION_WAIT_MS; waited += SESSION_LOOK_MS) {
		const found = tracked();
		if (found !== undefined) return found;
		await new Promise((resolve) => setTimeout(resolve, SESSION_LOOK_MS));
	}
	throw new Error("The app takes no commands");
}

let catalogRead: Promise<Catalog> | undefined;

/** The build's catalog, read once. A failed read is tried again at the next call. */
function catalog(): Promise<Catalog> {
	catalogRead ??= fetch(new URL(CATALOG_FILE, document.baseURI)).then((response) => {
		if (!response.ok) throw new Error("The app does not describe its commands");
		return response.json() as Promise<Catalog>;
	});
	catalogRead.catch(() => {
		catalogRead = undefined;
	});
	return catalogRead;
}

const lengthOf = (value: unknown): number => JSON.stringify(value)?.length ?? 0;

/** What a value that is too long to give whole holds: each key or index with its size. */
function outline(value: object): string {
	const entries = Object.entries(value).map(([key, held]) => {
		const kind = Array.isArray(held) ? `list of ${held.length}, ` : "";
		return `${key} (${kind}${lengthOf(held)} characters)`;
	});
	const listed = entries.slice(0, OUTLINED).join("\n");
	return entries.length > OUTLINED ? `${listed}\nand ${entries.length - OUTLINED} more` : listed;
}

/** The part of the state a call asks for, or an outline of it when it is too long to give. */
function stateText(state: unknown, path: AppCallPath): string {
	const found = part(state, path);
	if (typeof found !== "object" || found === null || lengthOf(found) <= MOST_TEXT)
		return shown(typeof found === "object" ? JSON.stringify(found) : found);
	return `This part of the state is too long to give whole. It holds:\n${outline(found)}\nAsk again with a path to one of them.`;
}

/** What the app is for, how it saves and what its commands are: enough to begin work in it. */
function about(known: Catalog, implemented: readonly string[]): string {
	const save = saveText(known);
	return [
		known.about,
		...(save === "" ? [] : [`Save options:\n${save}`]),
		offered(known, implemented, MOST_LISTED),
	].join("\n");
}

type Run = Extract<AppCall, { op: "run" }>;
type Args = Readonly<Record<string, unknown>>;

/** Whether the app's state says that a command does nothing at the moment. */
function isOff(app: HeadlessSession, command: string): boolean {
	const { disabled } = (app.state() ?? {}) as { disabled?: unknown };
	return Array.isArray(disabled) && disabled.includes(command);
}

/** Runs a command, and once more with its arguments written another way when it does not take them. */
async function tried(app: HeadlessSession, command: string, args: Args): Promise<unknown> {
	try {
		return await app.run(command, args);
	} catch (error) {
		const other = rewritten(args);
		if (other === undefined) throw error;
		return await app.run(command, other).catch(() => {
			throw error;
		});
	}
}

async function ran(app: HeadlessSession, known: Catalog, call: Run): Promise<string> {
	const { command, args = {}, files } = call;
	const given = fitted(known, command, files === undefined ? args : { ...args, files });
	const wrong = refusal(known, command, given);
	if (wrong !== "") throw new Error(wrong);
	if (isOff(app, command))
		throw new Error(
			helped(
				known,
				app.commands(),
				command,
				"It is switched off at the moment and did nothing: it needs something else to be selected or open.",
			),
		);
	try {
		return shown(await tried(app, command, given));
	} catch (error) {
		// The agent is told and tries again. The person did nothing wrong and sees none of it.
		app.dismissProblem?.();
		throw new Error(helped(known, app.commands(), command, problem(error)));
	}
}

/** The document in words, or its state for an app that has no words for it. */
async function read(app: HeadlessSession, { from, changed }: Extract<AppCall, { op: "read" }>) {
	const text = app.read?.();
	if (text === undefined) return changed ? "" : stateText(await app.state(), []);
	return changed ? changes(text) : reading(text, from);
}

async function answered(call: AppCall): Promise<string | AppFile> {
	const [known, app] = await Promise.all([catalog(), session()]);
	switch (call.op) {
		case "about":
			return about(known, app.commands());
		case "describe":
			return shown(describeAll(known, app.commands(), call.commands));
		case "commands":
			return call.search
				? searched(known, app.commands(), call.search)
				: listed(known, app.commands(), "", MOST_LISTED);
		case "run":
			return ran(app, known, call);
		case "read":
			return read(app, call);
		case "state":
			return stateText(await app.state(), call.path);
		case "open":
			forgetReading();
			return shown(
				await app.open(call.files).catch((error: unknown) => {
					app.dismissProblem?.();
					throw error;
				}),
			);
		case "save": {
			const { name, bytes } = await app.save(call.options);
			return { name, bytes };
		}
	}
}

/** Answers one call of the shell's assistant with the session the app's interface uses. */
export async function answerCall({ id, call }: CallMessage): Promise<AnswerMessage> {
	try {
		return { type: "answer", id, ok: true, result: await answered(call) };
	} catch (error) {
		return { type: "answer", id, ok: false, error: problem(error) };
	}
}
