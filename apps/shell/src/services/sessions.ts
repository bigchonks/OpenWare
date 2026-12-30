import type { JsonValue } from "@openware/tool-sdk";
import { type Accessor, createEffect, createRoot, createSignal, on, type Setter } from "solid-js";
import type { AskApp } from "../bridge/app-calls.ts";
import type { ShellTool } from "../releases.ts";
import { account } from "./account.ts";
import { ApiError } from "./api.ts";
import { type DeviceFiles, deviceFiles } from "./session-files.ts";
import { type FilesState, type Origin, SessionSaver } from "./session-saver.ts";
import { SHELL } from "./source.ts";
import { toastState } from "./toasts.ts";
import {
	type Owner,
	type SavedSession,
	type WorkSessionsApi,
	workSessionsApi,
} from "./work-sessions.ts";

/** How long a session's state settles after a change before it is uploaded. */
export const SAVE_DELAY_MS = 1500;

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Where a session's state is: nothing to keep yet, kept only in this tab because nobody is
 * signed in, on its way to the account, in the account, or refused by the account. Nothing is kept
 * of another person's document, which can only be viewed.
 */
export type SaveStatus = "none" | "unsaved" | "saving" | "saved" | "failed" | "view";

/** How another person's document came to be open. */
export interface Viewed {
	owner: Owner;
	/** What opens it again: the token of its link, or INVITED. */
	shared: string;
}

/** Why a shared document does not open. */
export type Refusal = "sign-in" | "not-shared" | "unavailable";

/** A shared document that did not open, for the page to say so. */
export interface RefusedDocument {
	tool: ShellTool;
	id: string;
	shared: string;
	reason: Refusal;
}

/** A session running in this tab: one copy of a browser app and the state it hands over. */
export interface OpenSession {
	readonly id: string;
	/** The app as released when the session opened. */
	readonly tool: ShellTool;
	/** Whose document it is, when another person shares it. */
	readonly viewed: Viewed | undefined;
	/** The latest state the app handed over, or the one the session opened with. */
	current(): JsonValue | null;
	title: Accessor<string>;
	status: Accessor<SaveStatus>;
	/** Why the last upload failed, while the status is "failed". */
	problem: Accessor<string>;
	/** The files inside the document that are on their way to the account, or cannot go there. */
	files: Accessor<FilesState>;
	/** A file of the state that this device lacks and the account has, or null. */
	file(path: string): Promise<ArrayBuffer | null>;
	/** Keeps the app's latest state; `title` is the name the app gives the session. */
	save(state: JsonValue, title?: string): void;
	/** The way to ask the running app things for the assistant, or null for an app that takes no calls. */
	ask: Accessor<AskApp | null | undefined>;
	/** Set by the app's frame as its page connects and goes. */
	connected(ask: AskApp | null | undefined): void;
}

interface Entry extends OpenSession {
	setTitle: Setter<string>;
	setStatus: Setter<SaveStatus>;
	setProblem: Setter<string>;
	/** State the account does not have yet. */
	pending: { state: JsonValue; title: string } | undefined;
	timer: ReturnType<typeof setTimeout> | undefined;
	uploading: Promise<void>;
	saver: SessionSaver;
	origin: Origin | undefined;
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

interface Store {
	remote: WorkSessionsApi;
	device: DeviceFiles;
	signedIn: () => boolean;
	accountKnown: () => Promise<unknown>;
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

interface EntryStart {
	tool: ShellTool;
	id: string;
	initial: JsonValue | null;
	title: string;
	status: SaveStatus;
	viewed?: Viewed;
	origin?: Origin | undefined;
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
		if (contents === undefined || !store.signedIn()) return;
		entry.pending = undefined;
		entry.setStatus("saving");
		try {
			keep(store, await entry.saver.save(contents, keepalive));
			if (entry.pending === undefined) entry.setStatus("saved");
		} catch (error) {
			entry.pending ??= contents;
			entry.setProblem(failureText(error));
			entry.setStatus("failed");
		}
	});
}

function createEntry(store: Store, start: EntryStart): Entry {
	const [title, setTitle] = createSignal(start.title);
	const [status, setStatus] = createSignal<SaveStatus>(start.status);
	const [problem, setProblem] = createSignal("");
	const [ask, setAsk] = createSignal<AskApp | null | undefined>();
	const [files, setFiles] = createSignal<FilesState>({ sending: undefined, problem: undefined });
	/** Shows how the files are doing, and says once that some are only on this device. */
	const showFiles = (next: FilesState) => {
		if (next.problem !== undefined && next.problem !== files().problem)
			toastState.show(SHELL, `${title()}: ${next.problem}`, "error");
		setFiles((now) => (next.sending === undefined ? next : { ...now, sending: next.sending }));
	};
	const about = { id: start.id, tool: start.tool.id };
	const saver = new SessionSaver(store, about, showFiles, start.origin);
	let latest = start.initial;
	const entry: Entry = {
		id: start.id,
		tool: start.tool,
		viewed: start.viewed,
		origin: start.origin,
		current: () => latest,
		title,
		status,
		problem,
		files,
		file: (path) => saver.file(path).catch(() => null),
		ask,
		connected: (next) => setAsk(() => next),
		setTitle,
		setStatus,
		setProblem,
		pending: undefined,
		timer: undefined,
		uploading: Promise.resolve(),
		saver,
		save(state, named) {
			if (start.viewed !== undefined) {
				latest = state;
				return;
			}
			const given = named?.trim() ?? "";
			if (given !== "") setTitle(given);
			latest = state;
			entry.pending = { state, title: title() };
			if (!store.signedIn()) {
				setStatus("unsaved");
				return;
			}
			setStatus("saving");
			clearTimeout(entry.timer);
			entry.timer = setTimeout(() => upload(store, entry), SAVE_DELAY_MS);
		},
	};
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
	return createEntry(store, { tool, id: crypto.randomUUID(), initial: null, title, status: "none" })
		.id;
}

/** Saves an opened session again when this device has files of it that the account lacks. */
async function sendLacking(store: Store, entry: Entry, state: JsonValue): Promise<void> {
	if (!(await entry.saver.lacksFiles(state)) || entry.pending !== undefined) return;
	entry.pending = { state, title: entry.title() };
	upload(store, entry);
}

/** Opens a session saved in the account, or answers null when the account has no such one. */
async function resume(store: Store, tool: ShellTool, id: string): Promise<string | null> {
	await store.accountKnown();
	if (!store.signedIn()) return null;
	try {
		const found = await store.remote.read(id);
		if (found.tool !== tool.id) return null;
		const { state, files, ...listed } = found;
		keep(store, listed);
		const running = find(store, id);
		if (running !== undefined) return running.id;
		const opened = { tool, id, initial: state, title: found.title, status: "saved" as const };
		const entry = createEntry(store, opened);
		await entry.saver.opened(state, files);
		void sendLacking(store, entry, state);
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
	const read = (hash: string) => store.remote.readSharedFile(hash, id, shared);
	const origin: Origin = { files, read };
	const viewed = { owner, shared };
	return createEntry(store, { tool, id, initial: state, title, status: "view", viewed, origin }).id;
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
	await store.accountKnown();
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
	const state = from?.current();
	if (from === undefined || state === undefined || !store.signedIn()) return undefined;
	const title = from.title();
	const { tool, origin } = from;
	const start = { tool, id: crypto.randomUUID(), initial: state, title, origin };
	const entry = createEntry(store, { ...start, status: "saving" });
	entry.pending = { state, title };
	upload(store, entry);
	return entry.id;
}

/** Sends what is not saved of a session yet. Answers whether the account has it all. */
async function saveNow(store: Store, id: string): Promise<boolean> {
	const entry = find(store, id);
	if (entry === undefined) return store.saved().some((session) => session.id === id);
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
	if (!store.signedIn()) {
		store.setSaved([]);
		return;
	}
	try {
		store.setSaved(await store.remote.list());
	} catch {
		// The list keeps what it had; the next refresh tries again.
	}
}

/** After signing in, the tab's sessions go to the account; after signing out, they stay here. */
function accountChanged(store: Store, nowSignedIn: boolean): void {
	const refused = store.refused();
	if (refused !== undefined) void view(store, refused.tool, refused.id, refused.shared);
	if (nowSignedIn) {
		void refresh(store);
		for (const entry of store.open()) if (entry.pending !== undefined) upload(store, entry);
		return;
	}
	store.setSaved([]);
	for (const entry of store.open())
		if (!["none", "view"].includes(entry.status())) entry.setStatus("unsaved");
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
	signedIn: () => boolean,
	accountKnown: () => Promise<unknown>,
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
			signedIn,
			accountKnown,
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
			for (const entry of open()) if (entry.pending !== undefined) upload(store, entry, keepalive);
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
	const signedIn = () => account.state().status === "signed-in";
	const store = createSessions(workSessionsApi, signedIn, () => account.currentUser());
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
