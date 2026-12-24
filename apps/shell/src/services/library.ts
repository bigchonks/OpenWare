import { createEffect, createMemo, createRoot, createSignal, on } from "solid-js";
import { releases } from "../releases.ts";
import { account } from "./account.ts";
import { inOpenwareApp } from "./desktop-window.ts";
import { SHELL } from "./source.ts";
import { toastState } from "./toasts.ts";
import { askProgram, STATE_EVENT } from "./window-program.ts";

/**
 * The apps on the computer, in the Openware app: which are installed and which have an update, as
 * the program says, and what installs, updates, starts and removes them. In a browser there are
 * none.
 */

/** Where an app stands on this computer, in the program's words (apps/desktop/src/model/rows.rs). */
const STANDINGS = [
	"browser",
	"available",
	"installed",
	"update",
	"elsewhere",
	"withdrawn",
] as const;
export type Standing = (typeof STANDINGS)[number];

export type Activity =
	| { kind: "installing"; received: number; total: number }
	| { kind: "removing" };

export interface LibraryApp {
	id: string;
	name: string;
	standing: Standing;
	/** The version on the computer, when the app is installed and says which it is. */
	installed: string | null;
	/** The version the platform offers. */
	version: string | null;
	/** The size of the download for this computer in bytes, or 0. */
	size: number;
	/** Whether the program can install the app, or its newer version, on this computer. */
	installable: boolean;
	busy: Activity | null;
	/** Why the last thing asked of the app failed. */
	problem: string | null;
	/** What the installed app still needs before it opens. */
	notice: string | null;
	/** Whether the app's window is open. */
	running: boolean;
	/** Whether the assistant may work in the installed app. */
	assistant: boolean;
}

export interface LibraryState {
	apps: LibraryApp[];
	/** Who is signed in, by the account's id. The apps share the sign-in and can end it. */
	account: string | null;
	loading: boolean;
	/** Why the platform could not be asked, when it could not. */
	problem: string | null;
	/** When the platform last answered, in milliseconds since 1970. */
	checked: number | null;
	/** Whether installed apps get an entry in the system's application menu. */
	shortcuts: boolean;
}

const textOrNull = (value: unknown): string | null =>
	typeof value === "string" && value !== "" ? value : null;
const count = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;

function readActivity(value: unknown): Activity | null {
	const activity = value as { kind?: unknown; received?: unknown; total?: unknown } | null;
	if (activity?.kind === "removing") return { kind: "removing" };
	if (activity?.kind !== "installing") return null;
	return {
		kind: "installing",
		received: count(activity.received),
		total: count(activity.total),
	};
}

function readApp(value: unknown): LibraryApp[] {
	const app = (value ?? {}) as Record<string, unknown>;
	const standing = STANDINGS.find((known) => known === app.standing);
	if (typeof app.id !== "string" || standing === undefined) return [];
	return [
		{
			id: app.id,
			name: textOrNull(app.name) ?? app.id,
			standing,
			installed: textOrNull(app.installed),
			version: textOrNull(app.version),
			size: count(app.size),
			installable: app.installable === true,
			busy: readActivity(app.busy),
			problem: textOrNull(app.problem),
			notice: textOrNull(app.notice),
			running: app.running === true,
			assistant: app.assistant === true,
		},
	];
}

/** What the program answered, when it is its list of apps. */
export function readLibrary(value: unknown): LibraryState | null {
	const state = (value ?? {}) as Record<string, unknown>;
	if (!Array.isArray(state.apps)) return null;
	return {
		apps: state.apps.flatMap(readApp),
		account: textOrNull(state.account),
		loading: state.loading === true,
		problem: textOrNull(state.problem),
		checked: typeof state.checked === "number" ? state.checked : null,
		shortcuts: state.shortcuts === true,
	};
}

/** Whether the app's program is on this computer. */
export const onComputer = (app: LibraryApp): boolean =>
	["installed", "update", "withdrawn"].includes(app.standing);

export const library = createRoot(() => {
	const [state, setState] = createSignal<LibraryState | null>(null);
	let asked = 0;
	let shown = 0;

	async function ask(method: string, path: string, body?: unknown): Promise<void> {
		asked += 1;
		const turn = asked;
		try {
			const answer = readLibrary(await askProgram(method, path, body));
			// An answer that a later one overtook says what was, not what is.
			if (answer === null || turn < shown) return;
			shown = turn;
			setState(answer);
		} catch {
			if (method !== "GET")
				toastState.show(SHELL, "The Openware app did not answer. Try again", "error");
		}
	}

	const load = () => ask("GET", "/library");
	const act = (action: string) => (id: string) => ask("POST", `/library/${action}`, { id });

	const apps = createMemo(() => state()?.apps ?? []);
	const outdated = createMemo(() => apps().filter((app) => app.standing === "update"));
	const listed = createMemo(() =>
		apps()
			.map((app) => app.id)
			.join(" "),
	);
	const person = createMemo(() => state()?.account);

	if (inOpenwareApp()) {
		void load();
		window.addEventListener(STATE_EVENT, () => void load());
		// The program names the apps in the release list too, by which the assistant knows them.
		createEffect(on(listed, () => void releases.load(), { defer: true }));
		createEffect(on(person, () => void account.refresh(), { defer: true }));
	}

	const install = act("install");
	return {
		/** What the program last said, or null in a browser and until it has answered. */
		state,
		find: (id: string) => apps().find((app) => app.id === id),
		/** The installed apps with a newer version. */
		outdated,
		/** Installs the app, or updates it to the version the platform offers. */
		install,
		uninstall: act("uninstall"),
		/** Opens the app in a window of its own. */
		start: act("start"),
		/** Shows the app's folder in the system's file manager. */
		reveal: act("reveal"),
		/** Lets the assistant work in an app that keeps agents out until the person agrees. */
		letAssistantIn: act("agents"),
		updateAll(): void {
			for (const app of outdated()) if (app.busy === null) void install(app.id);
		},
		refresh: () => ask("POST", "/library/refresh"),
		setShortcuts: (on: boolean) => ask("POST", "/library/shortcuts", { on }),
	};
});
