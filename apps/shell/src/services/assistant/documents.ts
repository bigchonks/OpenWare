import type { AskApp } from "../../bridge/app-calls.ts";
import { appHref, isDesktop } from "../../downloads.ts";
import { formatEdited } from "../../format.ts";
import { releases, type ShellTool } from "../../releases.ts";
import { router } from "../../router.ts";
import { account } from "../account.ts";
import { listCloudFiles, openCloudFile } from "../cloud.ts";
import { desktopWindow, inOpenwareApp } from "../desktop-window.ts";
import { handoffTargets } from "../handoff.ts";
import { sessionHref, sessions } from "../sessions.ts";
import { windowAsk } from "../window-session.ts";
import {
	installedDocument,
	lastInstalled,
	listInstalled,
	newInstalled,
	reopenInstalled,
} from "./installed.ts";

/** An app takes this long to start on a slow connection before the assistant gives up on it. */
const START_MS = 60_000;
const LOOK_MS = 50;
export const CLOUD = "file:";
/** The one document of a desktop window. */
const WINDOW_ID = "window";

/** A document open in this tab, as the assistant works in it. */
export interface OpenDocument {
	id: string;
	app: { id: string; name: string };
	readonly title: string;
	/** Waits for the app to start. */
	ask: () => Promise<AskApp>;
	/** Whether it holds nothing of the person's. Left out where every opened app starts anew. */
	fresh?: boolean;
}

/** What opening a document may need of the person: a yes or a no, until the request ends. */
export interface Permit {
	signal: AbortSignal;
	ask: (question: string) => Promise<boolean>;
}

async function started(
	read: () => AskApp | null | undefined,
	app: string,
	signal: AbortSignal,
): Promise<AskApp> {
	const until = Date.now() + START_MS;
	while (Date.now() < until) {
		signal.throwIfAborted();
		const ask = read();
		if (ask === null)
			throw new Error(`This version of ${app} takes no commands. It has to be opened again`);
		if (ask !== undefined) return ask;
		await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
	}
	throw new Error(`${app} did not start`);
}

function windowDocument(signal: AbortSignal): OpenDocument | undefined {
	const id = desktopWindow()?.app;
	if (id === undefined) return undefined;
	const name = releases.find(id)?.name ?? id;
	return {
		id: WINDOW_ID,
		app: { id, name },
		title: name,
		ask: () => started(windowAsk, name, signal),
	};
}

export function openDocument(id: string, signal: AbortSignal): OpenDocument | undefined {
	if (inOpenwareApp()) return installedDocument(id);
	if (desktopWindow() !== null) return id === WINDOW_ID ? windowDocument(signal) : undefined;
	const session = sessions.find(id);
	if (session === undefined) return undefined;
	const { id: app, name } = session.tool;
	return {
		id,
		app: { id: app, name },
		get title() {
			return session.title();
		},
		ask: () => started(session.ask, name, signal),
	};
}

/** The document on screen, or undefined on a page that shows none. */
export function shownDocument(signal: AbortSignal): OpenDocument | undefined {
	if (inOpenwareApp()) return lastInstalled();
	if (desktopWindow() !== null) return windowDocument(signal);
	const id = router.route().name === "workspace" ? sessions.active() : undefined;
	return id === undefined ? undefined : openDocument(id, signal);
}

function browserApp(id: string): ShellTool {
	const tool = releases.find(id);
	if (tool === undefined) throw new Error(`There is no app ${id}`);
	if (isDesktop(tool))
		throw new Error(`${tool.name} runs on the desktop only. It is at ${appHref(tool)}`);
	return tool;
}

/** Shows a session, a new one when `wanted` is null, and gives its document. */
async function show(
	tool: ShellTool,
	wanted: string | null,
	signal: AbortSignal,
): Promise<OpenDocument> {
	if (desktopWindow() !== null) throw new Error("This window has only its own app");
	const id = await sessions.show(tool, wanted);
	router.navigate(sessionHref(sessions.find(id) ?? { id, tool }));
	const document = openDocument(id, signal);
	if (document === undefined) throw new Error(`${tool.name} did not open`);
	return document;
}

export const newDocument = (app: string, permit: Permit): Promise<OpenDocument> =>
	inOpenwareApp() ? newInstalled(app, permit) : show(browserApp(app), null, permit.signal);

async function openFromCloud(id: string, app: string | undefined, signal: AbortSignal) {
	const file = await openCloudFile(id.slice(CLOUD.length));
	const able = handoffTargets(releases.tools(), undefined, file.name).filter(
		(tool) => !isDesktop(tool),
	);
	const tool = app === undefined ? able[0] : able.find((candidate) => candidate.id === app);
	if (tool === undefined)
		throw new Error(`${app ?? "No app here"} does not open ${JSON.stringify(file.name)}`);
	const document = await show(tool, null, signal);
	const ask = await document.ask();
	await ask({ op: "open", files: [{ name: file.name, bytes: new Uint8Array(file.data) }] });
	return document;
}

/** Shows one of the person's documents, or opens one of their cloud files in an app. */
export async function reopenDocument(
	id: string,
	app: string | undefined,
	permit: Permit,
): Promise<OpenDocument> {
	if (inOpenwareApp()) return reopenInstalled(id, app, permit);
	const { signal } = permit;
	if (id.startsWith(CLOUD)) return openFromCloud(id, app, signal);
	const tool =
		sessions.find(id)?.tool.id ?? sessions.saved().find((session) => session.id === id)?.tool;
	if (tool === undefined) throw new Error("There is no such document");
	const document = await show(browserApp(tool), id, signal);
	if (document.id !== id) throw new Error("That document could not be opened from the account");
	return document;
}

const line = (id: string, name: string, facts: string[]) =>
	`${id}  ${JSON.stringify(name)}  ${facts.join(", ")}`;

/** The person's documents and cloud files, one to a line, those whose name holds every word. */
export async function listDocuments(search: string): Promise<string> {
	if (inOpenwareApp()) return listInstalled(search);
	const signedIn = account.state().status === "signed-in";
	const [files] = await Promise.all([signedIn ? listCloudFiles() : [], sessions.refresh()]);
	const words = search.toLowerCase().split(/\s+/).filter(Boolean);
	const wanted = (name: string) => words.every((word) => name.toLowerCase().includes(word));
	const open = sessions
		.open()
		.map(
			(session) =>
				[
					session.title(),
					line(session.id, session.title(), [
						session.tool.name,
						session.viewed === undefined
							? "open now"
							: "open now, view only: changes are not saved",
					]),
				] as const,
		);
	const saved = sessions
		.saved()
		.filter((session) => sessions.find(session.id) === undefined)
		.map(
			(session) =>
				[
					session.title,
					line(session.id, session.title, [
						releases.find(session.tool)?.name ?? session.tool,
						`changed ${formatEdited(session.modifiedAt)}`,
					]),
				] as const,
		);
	const cloud = [...files]
		.sort((a, b) => b.modifiedAt - a.modifiedAt)
		.map(
			(file) =>
				[
					file.name,
					line(`${CLOUD}${file.id}`, file.name, [
						"cloud file",
						`changed ${formatEdited(file.modifiedAt)}`,
					]),
				] as const,
		);
	const listed = [...open, ...saved, ...cloud].flatMap(([name, text]) =>
		wanted(name) ? [text] : [],
	);
	return listed.length === 0 ? "There are none." : listed.join("\n");
}
