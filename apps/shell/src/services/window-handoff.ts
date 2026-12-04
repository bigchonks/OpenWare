import { desktopWindow, isToolId, windowHeaders } from "./desktop-window.ts";
import { type HandoffFile, handoffState, typeFromName } from "./handoff.ts";

/**
 * Files between a desktop window and the other Openware apps installed on the computer. The page
 * holds a saved file's bytes and the program knows the installed apps, so the page asks the
 * program which apps take a file and gives it the bytes to start one with. The other way round,
 * the program holds the files this app was started with or was sent, and the page fetches them.
 */
export const FILES_EVENT = "openware-window-files";

/** An app installed on this computer that a file can go to. */
export interface InstalledApp {
	id: string;
	name: string;
	project: string;
	installed: true;
}

const MOST_NAME = 255;
const FILE_ID = /^[0-9a-f]{1,64}$/;
const NO_ANSWER = "The app did not answer.";

/** A file's name without any folder, as the page shows and hands it on. */
function baseName(value: unknown): string {
	if (typeof value !== "string") return "";
	return value.slice(Math.max(value.lastIndexOf("/"), value.lastIndexOf("\\")) + 1);
}

function readTargets(value: unknown): InstalledApp[] {
	const listed = (value as { targets?: unknown } | null)?.targets;
	if (!Array.isArray(listed)) return [];
	return listed.flatMap((entry: { id?: unknown; name?: unknown; project?: unknown } | null) => {
		if (!isToolId(entry?.id) || typeof entry.name !== "string" || entry.name === "") return [];
		const project = typeof entry.project === "string" ? entry.project : entry.id;
		return [{ id: entry.id, name: entry.name.slice(0, MOST_NAME), project, installed: true }];
	});
}

/**
 * The installed apps that open a file with this name, or every one of several files, without
 * this app. None in a browser, and none when the program does not answer.
 */
export async function installedTargets(
	fileName: string | readonly string[],
): Promise<InstalledApp[]> {
	if (desktopWindow() === null) return [];
	const names = typeof fileName === "string" ? [fileName] : fileName;
	const query = new URLSearchParams(names.map((name) => ["name", name]));
	try {
		const response = await fetch(`/window/handoff/targets?${query}`, {
			cache: "no-store",
			headers: windowHeaders(),
		});
		return response.ok ? readTargets(await response.json()) : [];
	} catch {
		return [];
	}
}

async function problemOf(response: Response): Promise<string> {
	try {
		const body = (await response.json()) as { error?: { message?: unknown } };
		const message = body.error?.message;
		return typeof message === "string" && message !== "" ? message : NO_ANSWER;
	} catch {
		return NO_ANSWER;
	}
}

/** Asks the program, which answers with JSON, and fails with what the program says. */
async function ask(address: string, init: RequestInit): Promise<unknown> {
	let response: Response;
	try {
		response = await fetch(address, { ...init, headers: { ...windowHeaders(), ...init.headers } });
	} catch {
		throw new Error(NO_ANSWER);
	}
	if (!response.ok) throw new Error(await problemOf(response));
	return response.json().catch(() => null);
}

/** Has the program write one file on the computer, and returns the id it gives the file. */
async function stage(file: { name: string; data: ArrayBuffer }): Promise<string> {
	const query = new URLSearchParams({ name: file.name });
	const answer = (await ask(`/window/handoff/files?${query}`, {
		method: "POST",
		headers: { "Content-Type": "application/octet-stream" },
		body: file.data,
	})) as { id?: unknown } | null;
	if (typeof answer?.id !== "string" || !FILE_ID.test(answer.id)) throw new Error(NO_ANSWER);
	return answer.id;
}

/** Has the program write the files on the computer and start `target` with them, in this order. */
export async function sendToInstalled(
	target: string,
	files: readonly { name: string; data: ArrayBuffer }[],
): Promise<void> {
	const ids: string[] = [];
	// One after the other: the program keeps the files in the order they arrive.
	for (const file of files) ids.push(await stage(file));
	await ask("/window/handoff", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ target, files: ids }),
	});
}

interface Waiting {
	id: string;
	name: string;
}

function readWaiting(value: unknown): Waiting[] {
	const listed = (value as { files?: unknown } | null)?.files;
	if (!Array.isArray(listed)) return [];
	return listed.flatMap((entry: { id?: unknown; name?: unknown } | null) => {
		const name = baseName(entry?.name).slice(0, MOST_NAME);
		return typeof entry?.id === "string" && FILE_ID.test(entry.id) && name !== ""
			? [{ id: entry.id, name }]
			: [];
	});
}

const fetchWaiting = (id: string) =>
	fetch(`/window/files/${id}`, { cache: "no-store", headers: windowHeaders() });

/**
 * Takes the files that wait at the program, all of them in their order, as one handoff to this
 * window's app, which hears of it at once.
 */
async function takeWaiting(app: string): Promise<void> {
	const response = await fetch("/window/files", { cache: "no-store", headers: windowHeaders() });
	if (!response.ok) return;
	const files: HandoffFile[] = [];
	for (const waiting of readWaiting(await response.json())) {
		// Fetching a file takes it off the program's list.
		const fetched = await fetchWaiting(waiting.id);
		if (!fetched.ok) continue;
		files.push({
			name: waiting.name,
			type: typeFromName(waiting.name),
			data: await fetched.arrayBuffer(),
			lastModified: Date.now(),
		});
	}
	handoffState.offer(app, files);
}

/**
 * In a desktop window, takes the files the app was started with and those other apps send while
 * it is open. Returns a function that stops watching. Does nothing in a browser.
 */
export function watchWaitingFiles(): () => void {
	const shown = desktopWindow();
	if (shown === null) return () => {};
	let last: Promise<void> = Promise.resolve();
	// One after the other, so two arrivals never fetch the same file.
	const take = () => {
		last = last.then(() => takeWaiting(shown.app)).catch(() => {});
	};
	take();
	window.addEventListener(FILES_EVENT, take);
	return () => window.removeEventListener(FILES_EVENT, take);
}
