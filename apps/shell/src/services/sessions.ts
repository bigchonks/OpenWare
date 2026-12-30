import type { JsonValue } from "@openware/tool-sdk";
import { type Accessor, createEffect, createRoot, createSignal, on, type Setter } from "solid-js";
import type { ShellTool } from "../releases.ts";
import { account } from "./account.ts";
import { ApiError } from "./api.ts";
import { createEntry, type Entry, type EntryStart, type OpenSession } from "./session-entry.ts";
import { type DeviceFiles, deviceFiles } from "./session-files.ts";
import { goLive, LEAVE_MS, leaveSignedOut, stopLive } from "./session-live.ts";
import { type SavedSession, type WorkSessionsApi, workSessionsApi } from "./work-sessions.ts";

export { type OpenSession, SAVE_DELAY_MS, type SaveStatus, type Viewed } from "./session-entry.ts";

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Why a shared document does not open. */
export type Refusal = "sign-in" | "not-shared" | "unavailable";

/** A shared document that did not open, for the page to say so. */
export interface RefusedDocument {
	tool: ShellTool;
	id: string;
	shared: string;
	reason: Refusal;
}

/** The address of a session, which opens it again from the account after a reload. */
export function sessionHref(session: {
	id: string;
	tool: { id: string } | string;
	viewed?: { shared: string } | undefined;
}): string {
	const tool = typeof session.tool === "string" ? session.tool : session.tool.id;
	const shared = session.viewed === undefined ? "" : `&shared=${session.viewed.shared}`;
	return `/t/${tool}?session=${session.id}${shared}`;
}

/**
 * Whether an app hands its work to its session (`session.state`). Only then can the session be
 * saved to the account and opened again after a reload; the shell cannot read an app's work itself.
 */
export const keepsWork = (tool: Pick<ShellTool, "capabilities">) =>
	tool.capabilities.includes("session.state");

/** The name a new session of `tool` gets: the app's name, numbered after the first. */
export function defaultTitle(name: string, taken: ReadonlySet<string>): string {
	for (let number = 1; ; number += 1) {
		const title = number === 1 ? name : `${name} ${number}`;
		if (!taken.has(title)) return title;
	}
}

function failureText(error: unknown): string {
	if (error instanceof ApiError && error.code === "QUOTA_EXCEEDED") return error.message;
	return "The session could not be saved to your account. It is saved again after the next change.";
}

/** What the sessions ask of the account. */
export interface PersonState {
	signedIn: () => boolean;
	/** Resolves once it is known who is signed in. */
	known: () => Promise<unknown>;
	/** Whether people can work on a document together here. */
	liveOn: () => boolean;
}

interface Store {
	remote: WorkSessionsApi;
	device: DeviceFiles;
	person: PersonState;
	open: Accessor<Entry[]>;
	setOpen: Setter<Entry[]>;
	saved: Accessor<SavedSession[]>;
	setSaved: Setter<SavedSession[]>;
	active: Accessor<string | undefined>;
	setActive: Setter<string | undefined>;
	refused: Accessor<RefusedDocument | undefined>;
	setRefused: Setter<RefusedDocument | undefined>;
	/** When each open session was last on screen, by a counter. */
	shownAt: Map<string, number>;
	/** Addresses being opened, so a second look at one waits for the first. */
	showing: Map<string, Promise<string>>;
}

const find = (store: Store, id: string) => store.open().find((entry) => entry.id === id);

function keep(store: Store, session: SavedSession): void {
	store.setSaved((list) =>
		[session, ...list.filter((other) => other.id !== session.id)].sort(
			(a, b) => b.modifiedAt - a.modifiedAt,
		),
	);
}

/** Sends the session's waiting state after any upload still on its way, so writes keep their order. */
function upload(store: Store, entry: Entry, keepalive = false): void {
	clearTimeout(entry.timer);
	entry.timer = undefined;
	entry.uploading = entry.uploading.then(async () => {
		const contents = entry.pending;
		if (contents === undefined || !store.person.signedIn() || entry.live !== undefined) return;
		entry.pending = undefined;
		entry.setStatus("saving");
		try {
			keep(store, await entry.saver.save(contents, keepalive));
			if (entry.pending === undefined) entry.setStatus("saved");
			reconcile(store);
		} catch (error) {
			entry.pending ??= contents;
			if (error instanceof ApiError && error.code === "LIVE") {
				goLive(store.remote, entry);
				return;
			}
			entry.setProblem(failureText(error));
			entry.setStatus("failed");
		}
	});
}

/** Adds a session to this tab. */
function addEntry(store: Store, start: EntryStart): Entry {
	const { remote, device } = store;
	const { signedIn } = store.person;
	const entry = createEntry(
		{ remote, device, signedIn, upload: (one) => upload(store, one) },
		start,
	);
	store.setOpen((list) => [...list, entry]);
	return entry;
}

function start(store: Store, tool: ShellTool): string {
	const taken = new Set([
		...store
			.open()
			.filter((entry) => entry.tool.id === tool.id)
			.map((entry) => entry.title()),
		...store
			.saved()
			.filter((session) => session.tool === tool.id)
			.map((session) => session.title),
	]);
	const title = defaultTitle(tool.name, taken);
	return addEntry(store, { tool, id: crypto.randomUUID(), initial: null, title, status: "none" })
		.id;
}

/** Whether a session's document is one to work on together: its app can, and others can open it. */
const isTogether = (store: Store, entry: Entry) =>
	entry.tool.capabilities?.includes("session.live") === true &&
	store.person.liveOn() &&
	(entry.viewed !== undefined ||
		store.saved().find((session) => session.id === entry.id)?.shared === true);

/** Starts and ends working together as the account's list says which documents are shared. */
function reconcile(store: Store): void {
	for (const entry of store.open()) {
		if (isTogether(store, entry)) goLive(store.remote, entry);
		else if (entry.live !== undefined && entry.viewed === undefined)
			void entry.live.settled(LEAVE_MS).then(() => stopLive(entry));
	}
}

/** Saves an opened session again when this device has files of it that the account lacks. */
async function sendLacking(store: Store, entry: Entry, state: JsonValue): Promise<void> {
	if (!(await entry.saver.lacksFiles(state)) || entry.pending !== undefined) return;
	entry.pending = { state, title: entry.title() };
	upload(store, entry);
}

/** Opens a session saved in the account, or answers null when the account has no such one. */
async function resume(store: Store, tool: ShellTool, id: string): Promise<string | null> {
	await store.person.known();
	if (!store.person.signedIn()) return null;
	try {
		const found = await store.remote.read(id);
		if (found.tool !== tool.id) return null;
		const { state, files, ...listed } = found;
		keep(store, listed);
		const running = find(store, id);
		if (running !== undefined) return running.id;
		const opened = { tool, id, initial: state, title: found.title, status: "saved" as const };
		const entry = addEntry(store, opened);
		await entry.saver.opened(state, files);
		reconcile(store);
		if (entry.live === undefined) void sendLacking(store, entry, state);
		return id;
	} catch {
		return null;
	}
}

const refusal = (error: unknown): Refusal => {
	if (!(error instanceof ApiError)) return "unavailable";
	if (error.status === 401) return "sign-in";
	return error.status === 404 ? "not-shared" : "unavailable";
};

/** Opens a document that another person shares, or one's own by the same address. */
async function openShared(store: Store, tool: ShellTool, id: string, shared: string) {
	const { owner, state, files, title, ...found } = await store.remote.read(id, shared);
	if (found.tool !== tool.id) throw new ApiError(404, "NOT_FOUND", "It is another app's");
	if (owner === undefined) return resume(store, tool, id);
	const running = find(store, id);
	if (running !== undefined) return running.id;
	const viewed = { owner, shared };
	const entry = addEntry(store, { tool, id, initial: state, title, status: "view", viewed });
	await entry.saver.opened(state, files);
	if (isTogether(store, entry)) goLive(store.remote, entry);
	return id;
}

/**
 * Shows the shared document an address names. Resolves with its id, or with null when it does not
 * open: `refused` then says why, and it is tried again once somebody signs in.
 */
async function view(
	store: Store,
	tool: ShellTool,
	id: string,
	shared: string,
): Promise<string | null> {
	await store.person.known();
	try {
		const running = find(store, id);
		const shown =
			running?.tool.id === tool.id ? running.id : await openShared(store, tool, id, shared);
		if (shown === null) throw new ApiError(404, "NOT_FOUND", "No such document");
		activate(store, shown);
		return shown;
	} catch (error) {
		store.setActive(undefined);
		store.setRefused({ tool, id, shared, reason: refusal(error) });
		return null;
	}
}

/**
 * Copies a document that another person shares into the account, as it is on screen. Answers the
 * copy's id; its bar says how the save goes.
 */
function copy(store: Store, id: string): string | undefined {
	const from = find(store, id);
	const state = from?.onScreen();
	if (from === undefined || state === undefined || !store.person.signedIn()) return undefined;
	const title = from.title();
	const { tool } = from;
	const origin = from.saver.asOrigin();
	const start = { tool, id: crypto.randomUUID(), initial: state, title, origin };
	const entry = addEntry(store, { ...start, status: "saving" });
	entry.pending = { state, title };
	upload(store, entry);
	return entry.id;
}

/** Sends what is not saved of a session yet. Answers whether the account has it all. */
async function saveNow(store: Store, id: string): Promise<boolean> {
	const entry = find(store, id);
	if (entry === undefined) return store.saved().some((session) => session.id === id);
	if (entry.live !== undefined) {
		await entry.live.settled(LEAVE_MS);
		return true;
	}
	upload(store, entry);
	await entry.uploading;
	return entry.status() === "saved";
}

function activate(store: Store, id: string): void {
	store.setRefused(undefined);
	store.shownAt.set(id, Math.max(0, ...store.shownAt.values()) + 1);
	store.setActive(id);
}

/**
 * Shows the session an address names: one open in this tab, one saved in the account, or else a
 * new one. Resolves with the id of the session shown.
 */
function show(store: Store, tool: ShellTool, wanted: string | null): Promise<string> {
	const key = `${tool.id} ${wanted ?? ""}`;
	const known = wanted === null ? undefined : store.showing.get(key);
	if (known !== undefined) return known;
	const shown = (async () => {
		const running = wanted === null ? undefined : find(store, wanted);
		if (running !== undefined && running.tool.id === tool.id) return running.id;
		const resumed =
			wanted !== null && SESSION_ID.test(wanted) ? await resume(store, tool, wanted) : null;
		return resumed ?? start(store, tool);
	})();
	if (wanted !== null) store.showing.set(key, shown);
	return shown.then((id) => {
		store.showing.delete(key);
		activate(store, id);
		return id;
	});
}

/** Ends a session in this tab. Its latest state goes to the account first. */
function close(store: Store, id: string): void {
	const entry = find(store, id);
	if (entry === undefined) return;
	upload(store, entry);
	void entry.live?.settled(LEAVE_MS).then(() => stopLive(entry));
	store.setOpen((list) => list.filter((other) => other !== entry));
	store.shownAt.delete(id);
	if (store.active() === id) store.setActive(undefined);
}

/** Deletes a session from the account, and ends it in this tab. */
async function remove(store: Store, id: string): Promise<void> {
	const entry = find(store, id);
	if (entry !== undefined) {
		entry.pending = undefined;
		close(store, id);
		await entry.uploading;
	}
	await store.remote.remove(id);
	store.setSaved((list) => list.filter((session) => session.id !== id));
}

/** Reads the account's sessions again. Without an account the list is empty. */
async function refresh(store: Store): Promise<void> {
	if (!store.person.signedIn()) {
		store.setSaved([]);
		return;
	}
	try {
		store.setSaved(await store.remote.list());
		reconcile(store);
	} catch {
		// The list keeps what it had; the next refresh tries again.
	}
}

/** After signing in, the tab's sessions go to the account; after signing out, they stay here. */
function accountChanged(store: Store, nowSignedIn: boolean): void {
	const refused = store.refused();
	if (refused !== undefined) void view(store, refused.tool, refused.id, refused.shared);
	if (nowSignedIn) {
		// Somebody signed in may be able to change what a guest could only view.
		for (const entry of store.open()) entry.live?.again();
		void refresh(store);
		for (const entry of store.open()) if (entry.pending !== undefined) upload(store, entry);
		return;
	}
	store.setSaved([]);
	for (const entry of store.open()) {
		// The room knew who was signed in, so another person's document stays as it is on screen.
		if (entry.live !== undefined) leaveSignedOut(entry);
		if (!["none", "view"].includes(entry.status())) entry.setStatus("unsaved");
	}
}

/**
 * The open session shown last. With `tool` it is one of that app's to work in, where handed-over
 * files go, so never another person's document.
 */
function latest(store: Store, tool?: string): OpenSession | undefined {
	return store
		.open()
		.filter((entry) => tool === undefined || (entry.tool.id === tool && entry.viewed === undefined))
		.sort((a, b) => (store.shownAt.get(b.id) ?? 0) - (store.shownAt.get(a.id) ?? 0))[0];
}

/**
 * The sessions of this tab and of the account. Each app opened in the tab runs until its session
 * is closed, so switching between sessions keeps their work. For a signed-in person every change
 * an app hands over is uploaded once it settles, so the account lists the session and opens it
 * again on any computer. Signed out, sessions last as long as the tab.
 */
export function createSessions(
	remote: WorkSessionsApi,
	person: PersonState,
	device: DeviceFiles = deviceFiles,
) {
	const [open, setOpen] = createSignal<Entry[]>([]);
	const [saved, setSaved] = createSignal<SavedSession[]>([]);
	const [active, setActive] = createSignal<string | undefined>();
	const [refused, setRefused] = createSignal<RefusedDocument | undefined>();
	const store: Store = {
		...{
			remote,
			device,
			person,
			open,
			setOpen,
			saved,
			setSaved,
			active,
			setActive,
			refused,
			setRefused,
		},
		shownAt: new Map(),
		showing: new Map(),
	};
	return {
		/** Sessions running in this tab, in the order they opened. */
		open: open as Accessor<readonly OpenSession[]>,
		/** The account's sessions, last changed first. */
		saved,
		/** The id of the session the workspace shows. */
		active,
		find: (id: string): OpenSession | undefined => find(store, id),
		show: (tool: ShellTool, wanted: string | null) => show(store, tool, wanted),
		/** Shows a document that another person shares. `shared` is what its address says of that. */
		view: (tool: ShellTool, id: string, shared: string) => view(store, tool, id, shared),
		/** The shared document of the address on screen, while it does not open. */
		refused,
		copy: (id: string) => copy(store, id),
		saveNow: (id: string) => saveNow(store, id),
		close: (id: string) => close(store, id),
		remove: (id: string) => remove(store, id),
		refresh: () => refresh(store),
		/** Sends every session's waiting state now, as the page is hidden or closed. */
		flush(keepalive: boolean): void {
			for (const entry of open()) {
				if (entry.pending !== undefined) upload(store, entry, keepalive);
				entry.live?.flush();
			}
		},
		accountChanged: (nowSignedIn: boolean) => accountChanged(store, nowSignedIn),
		latest: (tool?: string) => latest(store, tool),
		/** Where an app opens: its open session shown last, or a new session. */
		hrefFor(tool: string): string {
			const session = latest(store, tool);
			return session === undefined ? `/t/${tool}` : sessionHref(session);
		},
	};
}

export type Sessions = ReturnType<typeof createSessions>;

export const sessions = createRoot(() => {
	const store = createSessions(workSessionsApi, {
		signedIn: () => account.state().status === "signed-in",
		known: () => account.currentUser(),
		liveOn: account.liveOn,
	});
	createEffect(
		on(account.who, ({ status }, previous) => {
			if (status === "loading" || status === "unavailable") return;
			if (previous === undefined && status === "signed-out") return;
			store.accountChanged(status === "signed-in");
		}),
	);
	if (typeof document !== "undefined") {
		// A hidden tab still runs, so a normal request finishes. A closing page needs keepalive,
		// which browsers allow for bodies up to 64 KB; larger states went out after their last change.
		document.addEventListener("visibilitychange", () => {
			if (document.visibilityState === "hidden") store.flush(false);
		});
		window.addEventListener("pagehide", () => store.flush(true));
	}
	return store;
});
