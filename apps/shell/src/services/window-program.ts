import type { VersionChanges } from "@openware/platform/manifest";
import { createRoot, createSignal } from "solid-js";
import { desktopWindow, programWindow, staysInWindow, windowHeaders } from "./desktop-window.ts";

/**
 * What the program of a desktop window says about itself at /window: the website it belongs to,
 * its update channel and its updates. The page reads it at start and whenever the program says it
 * changed, and asks the program to check, to install and to follow another channel.
 */
export const STATE_EVENT = "openware-window-state";

/** How often the page rereads the state while the program checks or installs. */
export const POLL_MS = 500;

export interface ProgramUpdate {
	version: string;
	/** The download's size in bytes, or 0 when the program knows none. */
	size: number;
	/** Whether the program can install it itself. Otherwise `page` has the download. */
	installable: boolean;
	/** The app's page on the website, or null when the program named none that may be opened. */
	page: string | null;
	changes: VersionChanges[];
}

export interface ProgramUpdates {
	/** Whether this build can look for updates at all. */
	supported: boolean;
	/** Whether the program installs new versions without asking. */
	automatic: boolean;
	/** The version that is installed already and runs from the program's next start on. */
	ready: string | null;
	state: "idle" | "checking" | "installing";
	/** Whether a check has finished since the program started. */
	checked: boolean;
	available: ProgramUpdate | null;
	progress: { received: number; total: number } | null;
	problem: string | null;
}

export interface ProgramState {
	app: string;
	name: string;
	version: string;
	/** The website of the channel, without a slash at its end, or null when the build has none. */
	site: string | null;
	channel: string;
	channels: string[];
	updates: ProgramUpdates;
}

const MOST_TEXT = 2000;

const text = (value: unknown): string =>
	typeof value === "string" ? value.slice(0, MOST_TEXT) : "";
const amount = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
const texts = (value: unknown): string[] =>
	Array.isArray(value) ? value.filter((item) => typeof item === "string").map(text) : [];

/** An http or https address as it was given, or null for anything else. */
function webAddress(value: unknown): URL | null {
	if (typeof value !== "string") return null;
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:" ? url : null;
	} catch {
		return null;
	}
}

function readChanges(value: unknown): VersionChanges[] {
	if (!Array.isArray(value)) return [];
	return value
		.filter((entry) => typeof entry === "object" && entry !== null)
		.map((entry: Record<string, unknown>) => ({
			version: text(entry.version),
			date: text(entry.date),
			added: texts(entry.added),
			fixed: texts(entry.fixed),
		}))
		.filter((entry) => entry.version !== "");
}

function readUpdate(value: unknown): ProgramUpdate | null {
	if (typeof value !== "object" || value === null) return null;
	const update = value as Record<string, unknown>;
	const version = text(update.version);
	if (version === "") return null;
	return {
		version,
		size: amount(update.size),
		installable: update.installable === true,
		page: webAddress(update.page)?.href ?? null,
		changes: readChanges(update.changes),
	};
}

function readUpdates(value: unknown): ProgramUpdates {
	const updates = (typeof value === "object" && value !== null ? value : {}) as Record<
		string,
		unknown
	>;
	const progress = updates.progress as { received?: unknown; total?: unknown } | null | undefined;
	const state = updates.state;
	return {
		supported: updates.supported === true,
		automatic: updates.automatic === true,
		ready: text(updates.ready) === "" ? null : text(updates.ready),
		state: state === "checking" || state === "installing" ? state : "idle",
		checked: updates.checked === true,
		available: readUpdate(updates.available),
		progress:
			typeof progress === "object" && progress !== null
				? { received: amount(progress.received), total: amount(progress.total) }
				: null,
		problem: text(updates.problem) === "" ? null : text(updates.problem),
	};
}

/** What the program answered, when it is a state. Anything it did not say reads as nothing. */
export function readProgramState(value: unknown): ProgramState | null {
	if (typeof value !== "object" || value === null) return null;
	const state = value as Record<string, unknown>;
	if (typeof state.app !== "string" || typeof state.updates !== "object") return null;
	return {
		app: state.app,
		name: text(state.name),
		version: text(state.version),
		site: webAddress(state.site)?.origin ?? null,
		channel: text(state.channel),
		channels: texts(state.channels),
		updates: readUpdates(state.updates),
	};
}

/**
 * Where an address leads outside the window: an http or https address as it is, and a path of
 * the website on `site`. Null when there is no such place.
 */
export function outsideAddress(address: string, site: string | null): string | null {
	const absolute = webAddress(address);
	if (absolute !== null) return /^https?:\/\//i.test(address) ? absolute.href : null;
	const path = address.startsWith("/") && !address.startsWith("//");
	return site !== null && path ? `${site}${address}` : null;
}

const NO_ANSWER = "The app did not answer. Try again.";

/** Asks the program at /window and gives its answer, or null for one without a body. */
export async function askProgram(method: string, path: string, body?: unknown): Promise<unknown> {
	const response = await fetch(`/window${path}`, {
		method,
		cache: "no-store",
		headers: {
			...windowHeaders(),
			...(body === undefined ? {} : { "Content-Type": "application/json" }),
		},
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
	if (!response.ok) throw new Error(NO_ANSWER);
	return response.status === 204 ? null : response.json();
}

export const program = createRoot(() => {
	const [state, setState] = createSignal<ProgramState | null>(null);
	const [loaded, setLoaded] = createSignal(false);
	const [failure, setFailure] = createSignal<string | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function call(method: string, path: string, body?: unknown): Promise<ProgramState> {
		const answer = readProgramState(await askProgram(method, path, body));
		if (answer === null) throw new Error(NO_ANSWER);
		return answer;
	}

	function apply(next: ProgramState): void {
		setState(next);
		setLoaded(true);
		clearTimeout(timer);
		// The program says when its state changed; while it works the page also asks, for progress.
		if (next.updates.state !== "idle") timer = setTimeout(() => void load(), POLL_MS);
	}

	async function load(): Promise<void> {
		try {
			apply(await call("GET", "/state"));
		} catch {
			// A program that restarts for an update answers nothing for a moment.
			setLoaded(true);
		}
	}

	async function ask(path: string, body?: unknown): Promise<boolean> {
		setFailure(null);
		try {
			apply(await call("POST", path, body));
			return true;
		} catch {
			setFailure(NO_ANSWER);
			return false;
		}
	}

	if (programWindow() !== null) {
		void load();
		window.addEventListener(STATE_EVENT, () => void load());
	}

	return {
		/** What the program last said, or null in a browser and until it has answered. */
		state,
		/** Whether the program has been asked and has answered or failed to. */
		loaded,
		/** Why the last request to the program got no answer. */
		failure,
		/** The website the window belongs to, or null when it has none. */
		site: () => state()?.site ?? null,
		load,
		/** Asks the program to look for an update now. */
		check: () => ask("/updates/check"),
		/**
		 * Asks the program to install the update it found, or to start the one it has installed. It
		 * restarts itself when that worked.
		 */
		install: () => ask("/updates/install"),
		/** Has the program install new versions without asking, or ask first. */
		setAutomatic: (on: boolean) => ask("/updates/automatic", { on }),
		/** Follows another update channel. The site and the session differ, so the page loads anew. */
		async follow(channel: string): Promise<void> {
			if (await ask("/channel", { channel })) location.reload();
		},
	};
});

/**
 * Opens an address in the system browser: the program makes no second window. A path is a page
 * of the website the window belongs to. Answers whether there was anything to open.
 */
export function openOutside(address: string): boolean {
	const target = outsideAddress(address, program.site());
	if (target !== null) window.open(target);
	return target !== null;
}

/**
 * The address a link carries in a desktop window: the window's own page as it is, and every
 * other page at its place on the website, so that opening it any way leads to the browser.
 */
export function windowHref(href: string): string {
	const shown = desktopWindow();
	if (shown === null) return href;
	const url = new URL(href, location.href);
	const here = url.protocol === location.protocol && url.host === location.host;
	if (here && staysInWindow(shown, url.pathname)) return href;
	const path = here ? `${url.pathname}${url.search}${url.hash}` : url.href;
	return outsideAddress(path, program.site()) ?? href;
}
