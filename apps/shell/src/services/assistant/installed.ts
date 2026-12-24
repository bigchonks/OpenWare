import type { AskApp } from "../../bridge/app-calls.ts";
import { formatEdited } from "../../format.ts";
import { releases } from "../../releases.ts";
import { account } from "../account.ts";
import { askInstalled, openedFresh } from "../app-link.ts";
import { listCloudFiles, openCloudFile } from "../cloud.ts";
import { handoffTargets } from "../handoff.ts";
import { type LibraryApp, library, onComputer } from "../library.ts";
import { CLOUD, type OpenDocument, type Permit } from "./documents.ts";

/**
 * The assistant's documents in the Openware app: every installed app has one window with one
 * document, which goes by the app's id.
 */
const INSTALL_MS = 15 * 60_000;
const LOOK_MS = 200;
const DECLINED = "The person declined this. Ask them what they want instead";

/** The app the assistant worked in last, while its window is open. */
let last: string | undefined;

const documentIn = (app: LibraryApp, ask: AskApp): OpenDocument => ({
	id: app.id,
	app: { id: app.id, name: app.name },
	title: app.name,
	ask: async () => ask,
});

export function installedDocument(id: string): OpenDocument | undefined {
	const app = library.find(id);
	return app?.running === true ? documentIn(app, askInstalled(id)) : undefined;
}

export const lastInstalled = (): OpenDocument | undefined =>
	last === undefined ? undefined : installedDocument(last);

async function until(done: () => boolean, signal: AbortSignal, within: number): Promise<boolean> {
	const end = Date.now() + within;
	while (!done()) {
		if (Date.now() > end) return false;
		signal.throwIfAborted();
		await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
	}
	return true;
}

/** Installs the app once the person agreed. */
async function install(app: LibraryApp, permit: Permit): Promise<void> {
	if (!app.installable) throw new Error(`${app.name} has no download for this computer`);
	if (!(await permit.ask(`Install ${app.name}?`))) throw new Error(DECLINED);
	await library.install(app.id);
	const idle = () => library.find(app.id)?.busy === null;
	if (!(await until(idle, permit.signal, INSTALL_MS))) throw new Error("The install did not end");
	const now = library.find(app.id);
	if (now === undefined || !onComputer(now))
		throw new Error(now?.problem ?? `${app.name} could not be installed`);
}

/** Opens the app's window, or brings it to the front, and gives its document. */
async function openWindow(id: string, permit: Permit): Promise<OpenDocument> {
	const app = library.find(id);
	if (app === undefined) throw new Error(`There is no app ${id}`);
	if (!onComputer(app)) await install(app, permit);
	if (library.find(id)?.assistant !== true) {
		const agreed = await permit.ask(`Let the assistant work in ${app.name}?`);
		if (!agreed) throw new Error(DECLINED);
		await library.letAssistantIn(id);
	}
	const wasOpen = library.find(id)?.running === true;
	await library.start(id);
	const problem = library.find(id)?.problem;
	if (problem) throw new Error(problem);
	last = id;
	// The first answer comes once the window is there.
	const fresh = await openedFresh(id);
	const document = documentIn(app, askInstalled(id));
	return { ...document, fresh: fresh && !wasOpen };
}

/** Opens an app's window for new work. What the person left in it stays until they agree. */
export const newInstalled = (app: string, permit: Permit): Promise<OpenDocument> =>
	openWindow(app, permit);

/** Shows an app's document, or opens a cloud file in an app that takes it. */
export async function reopenInstalled(
	id: string,
	app: string | undefined,
	permit: Permit,
): Promise<OpenDocument> {
	if (!id.startsWith(CLOUD)) return openWindow(id, permit);
	const file = await openCloudFile(id.slice(CLOUD.length));
	const able = handoffTargets(releases.tools(), undefined, file.name);
	const installed = able.find((tool) => {
		const known = library.find(tool.id);
		return known !== undefined && onComputer(known);
	});
	const chosen = app === undefined ? (installed ?? able[0]) : able.find((tool) => tool.id === app);
	if (chosen === undefined)
		throw new Error(`${app ?? "No app"} does not open ${JSON.stringify(file.name)}`);
	const document = await openWindow(chosen.id, permit);
	if (document.fresh !== true && !(await permit.ask(`Replace what is open in ${chosen.name}?`)))
		throw new Error(DECLINED);
	const ask = await document.ask();
	await ask({ op: "open", files: [{ name: file.name, bytes: new Uint8Array(file.data) }] });
	return document;
}

/** The apps' documents and the person's cloud files, one to a line, those with every word. */
export async function listInstalled(search: string): Promise<string> {
	const signedIn = account.state().status === "signed-in";
	const files = signedIn ? await listCloudFiles() : [];
	const words = search.toLowerCase().split(/\s+/).filter(Boolean);
	const wanted = (name: string) => words.every((word) => name.toLowerCase().includes(word));
	const apps = (library.state()?.apps ?? []).filter(onComputer).map(({ id, name, running }) => ({
		name,
		line: `${id}  the document in ${name}'s window, ${running ? "open now" : "not open"}`,
	}));
	const cloud = [...files]
		.sort((a, b) => b.modifiedAt - a.modifiedAt)
		.map((file) => ({
			name: file.name,
			line: `${CLOUD}${file.id}  ${JSON.stringify(file.name)}  cloud file, changed ${formatEdited(file.modifiedAt)}`,
		}));
	const listed = [...apps, ...cloud].filter(({ name }) => wanted(name)).map(({ line }) => line);
	return listed.length === 0 ? "There are none." : listed.join("\n");
}
