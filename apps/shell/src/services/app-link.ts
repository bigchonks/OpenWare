import type { AppCall, AppFile } from "@openware/tool-sdk";
import type { AskApp } from "../bridge/app-calls.ts";
import { desktopWindow, windowHeaders } from "./desktop-window.ts";
import { windowAsk, windowFresh } from "./window-session.ts";

/**
 * What the assistant asks of an app in another window. The Openware app holds the conversation, and
 * each installed app has a window of its own. The programs of the two carry the messages between
 * them. A message is one line of JSON and then the bytes of the files it names, in order.
 */
export const CALLS_EVENT = "openware-window-calls";

/** Asked beside the calls every app answers: whether the window opened on an empty document. */
type Asked = AppCall | { op: "fresh" };
type Answer =
	| { ok: true; result: string }
	| { ok: true; file: AppFile }
	| { ok: false; error: string };

const NO_ANSWER = "The app did not answer";
const START_MS = 60_000;
const LOOK_MS = 50;
const NEWLINE = 10;

interface Named {
	name: string;
	size: number;
}

function message(head: object, files: readonly AppFile[]): Uint8Array<ArrayBuffer> {
	const line = new TextEncoder().encode(`${JSON.stringify(head)}\n`);
	const bytes = new Uint8Array(files.reduce((sum, { bytes }) => sum + bytes.length, line.length));
	bytes.set(line);
	let at = line.length;
	for (const file of files) {
		bytes.set(file.bytes, at);
		at += file.bytes.length;
	}
	return bytes;
}

function parts(bytes: Uint8Array): { head: Record<string, unknown>; rest: Uint8Array } {
	const end = bytes.indexOf(NEWLINE);
	if (end < 0) throw new Error(NO_ANSWER);
	const head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end)));
	return { head, rest: bytes.subarray(end + 1) };
}

function filesOf(named: readonly Named[], rest: Uint8Array): AppFile[] {
	let at = 0;
	return named.map(({ name, size }) => {
		at += size;
		return { name, bytes: rest.slice(at - size, at) };
	});
}

const nameOf = ({ name, bytes }: AppFile): Named => ({ name, size: bytes.length });

export function writeCall(call: Asked): Uint8Array<ArrayBuffer> {
	const files = "files" in call ? (call.files ?? []) : [];
	return message({ ...call, files: files.map(nameOf) }, files);
}

export function readCall(bytes: Uint8Array): Asked {
	const { head, rest } = parts(bytes);
	const files = filesOf((head.files ?? []) as Named[], rest);
	const { files: _, ...call } = head;
	return (files.length === 0 ? call : { ...call, files }) as Asked;
}

export function writeAnswer(answer: Answer): Uint8Array<ArrayBuffer> {
	return "file" in answer
		? message({ ok: true, file: nameOf(answer.file) }, [answer.file])
		: message(answer, []);
}

export function readAnswer(bytes: Uint8Array): string | AppFile {
	const { head, rest } = parts(bytes);
	if (head.ok !== true) throw new Error(typeof head.error === "string" ? head.error : NO_ANSWER);
	const [file] = head.file === undefined ? [] : filesOf([head.file as Named], rest);
	return file ?? String(head.result ?? "");
}

async function askWindow(app: string, call: Asked): Promise<string | AppFile> {
	const response = await fetch(`/window/apps/${app}`, {
		method: "POST",
		cache: "no-store",
		headers: { ...windowHeaders(), "Content-Type": "application/octet-stream" },
		body: writeCall(call),
	});
	if (!response.ok) throw new Error(NO_ANSWER);
	return readAnswer(new Uint8Array(await response.arrayBuffer()));
}

/** In the Openware app: asks the window of an installed app, which may still be opening. */
export const askInstalled =
	(app: string): AskApp =>
	(call) =>
		askWindow(app, call);

/** Whether the app's window opened on an empty document, which holds nothing of the person's. */
export const openedFresh = async (app: string): Promise<boolean> =>
	(await askWindow(app, { op: "fresh" })) === "true";

/** The app in this window, once its page has connected. */
async function started(): Promise<AskApp> {
	const until = Date.now() + START_MS;
	while (Date.now() < until) {
		const ask = windowAsk();
		if (ask === null) throw new Error("This version of the app takes no commands. Update it first");
		if (ask !== undefined) return ask;
		await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
	}
	throw new Error("The app did not start");
}

async function answerTo(call: Asked): Promise<Answer> {
	try {
		const ask = await started();
		if (call.op === "fresh") return { ok: true, result: String(await windowFresh()) };
		const result = await ask(call);
		return typeof result === "string" ? { ok: true, result } : { ok: true, file: result };
	} catch (error) {
		return { ok: false, error: error instanceof Error ? error.message : String(error) };
	}
}

async function answerAll(): Promise<void> {
	for (;;) {
		const headers = windowHeaders();
		const waiting = await fetch("/window/calls", { cache: "no-store", headers });
		const id = waiting.headers.get("X-Call");
		if (waiting.status !== 200 || id === null) return;
		const answer = await answerTo(readCall(new Uint8Array(await waiting.arrayBuffer())));
		await fetch(`/window/calls/${id}`, { method: "POST", headers, body: writeAnswer(answer) });
	}
}

/**
 * In an app's own window, answers what the Openware app's assistant asks, one call after the other.
 * Returns a function that stops. Does nothing anywhere else.
 */
export function watchCalls(): () => void {
	if (desktopWindow() === null) return () => {};
	let last: Promise<void> = Promise.resolve();
	const take = () => {
		last = last.then(answerAll).catch(() => {});
	};
	take();
	window.addEventListener(CALLS_EVENT, take);
	return () => window.removeEventListener(CALLS_EVENT, take);
}
