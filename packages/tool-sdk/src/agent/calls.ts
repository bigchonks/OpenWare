import { type HeadlessSession, SESSION_GLOBAL } from "../headless/index.ts";
import type { AnswerMessage, CallMessage } from "../protocol.ts";
import type { AppCall, AppFile } from "../types.ts";
import { MOST_TEXT, part, shown } from "./answers.ts";
import { type Catalog, describe, list, saveText } from "./catalog.ts";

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

let reading: Promise<Catalog> | undefined;

/** The build's catalog, read once. A failed read is tried again at the next call. */
function catalog(): Promise<Catalog> {
	reading ??= fetch(new URL(CATALOG_FILE, document.baseURI)).then((response) => {
		if (!response.ok) throw new Error("The app does not describe its commands");
		return response.json() as Promise<Catalog>;
	});
	reading.catch(() => {
		reading = undefined;
	});
	return reading;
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

async function described(ids: string[]): Promise<string> {
	const known = await catalog();
	return ids
		.map((id) => {
			const text = describe(known, id);
			if (text === undefined) throw new Error(`${id} is not a command`);
			return text;
		})
		.join("\n\n");
}

async function about(): Promise<string> {
	const known = await catalog();
	const save = saveText(known);
	return save === "" ? known.about : `${known.about}\nSave options:\n${save}`;
}

async function answered(call: AppCall): Promise<string | AppFile> {
	if (call.op === "about") return shown(await about());
	if (call.op === "describe") return shown(await described(call.commands));
	const app = await session();
	switch (call.op) {
		case "commands":
			return shown(list(await catalog(), app.commands(), call.search ?? ""));
		case "run":
			return shown(
				await app.run(
					call.command,
					call.files === undefined ? call.args : { ...call.args, files: call.files },
				),
			);
		case "state":
			return stateText(await app.state(), call.path);
		case "open":
			return shown(await app.open(call.files));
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
