import type { LivePerson } from "@openware/platform/live-messages";
import type { JsonValue, OtherPerson, SessionChange } from "@openware/tool-sdk";
import { type Accessor, createSignal, type Setter } from "solid-js";
import type { AskApp } from "../bridge/app-calls.ts";
import type { TellApp } from "../bridge/session-link.ts";
import type { ShellTool } from "../releases.ts";
import type { LiveSession } from "./live-session.ts";
import type { DeviceFiles } from "./session-files.ts";
import { type FilesState, type Origin, SessionSaver } from "./session-saver.ts";
import { SHELL } from "./source.ts";
import { toastState } from "./toasts.ts";
import type { Owner, WorkSessionsApi } from "./work-sessions.ts";

/** How long a session's state settles after a change before it is uploaded. */
export const SAVE_DELAY_MS = 1500;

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

/** A session running in this tab: one copy of a browser app and the state it hands over. */
export interface OpenSession {
	readonly id: string;
	/** The app as released when the session opened. */
	readonly tool: ShellTool;
	/** Whose document it is, when another person shares it. */
	readonly viewed: Viewed | undefined;
	/** Whether the person may change it. Only another person's document can be one they may not. */
	canEdit: Accessor<boolean>;
	/** Who else has the document open now. */
	people: Accessor<LivePerson[]>;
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
	/**
	 * Keeps the app's latest state; `title` is the name the app gives the session, and `version` the
	 * version of the shared document the state was made from.
	 */
	save(state: JsonValue, title?: string, version?: number): void;
	/** The app's page was given `current`. */
	loaded(): void;
	/** Set by the app's frame: the way to tell the app what other people change. */
	follows(tell: TellApp | undefined): void;
	/** Shows the other people in the document where this one is in it. */
	showPlace(place: JsonValue): void;
	/** The way to ask the running app things for the assistant, or null for an app that takes no calls. */
	ask: Accessor<AskApp | null | undefined>;
	/** Set by the app's frame as its page connects and goes. */
	connected(ask: AskApp | null | undefined): void;
}

export interface Entry extends OpenSession {
	setTitle: Setter<string>;
	setStatus: Setter<SaveStatus>;
	setProblem: Setter<string>;
	/** State the account does not have yet. */
	pending: { state: JsonValue; title: string } | undefined;
	timer: ReturnType<typeof setTimeout> | undefined;
	uploading: Promise<void>;
	saver: SessionSaver;
	setCanEdit: Setter<boolean>;
	setPeople: Setter<LivePerson[]>;
	live: LiveSession | undefined;
	/** Notes what the app has on screen after a change it was told of. */
	tell(change: SessionChange): void;
	/** Tells the app who else is in the document, and where. */
	tellPeople(people: OtherPerson[]): void;
	/** Where the app last said the person is. */
	place: JsonValue;
	/** What the app has on screen, also what is not to be saved. */
	onScreen(): JsonValue | null;
}

export interface EntryStart {
	tool: ShellTool;
	id: string;
	initial: JsonValue | null;
	title: string;
	status: SaveStatus;
	viewed?: Viewed;
	/** The document this one is a copy of. */
	origin?: Origin;
}

/** What a session needs of the page around it. */
export interface EntryHost {
	remote: WorkSessionsApi;
	device: DeviceFiles;
	signedIn: () => boolean;
	/** Sends the entry's waiting state to the account. */
	upload: (entry: Entry) => void;
}

function createShown(start: EntryStart) {
	const [title, setTitle] = createSignal(start.title);
	const [status, setStatus] = createSignal<SaveStatus>(start.status);
	const [problem, setProblem] = createSignal("");
	const [ask, setAsk] = createSignal<AskApp | null | undefined>();
	const [files, setFiles] = createSignal<FilesState>({ sending: undefined, problem: undefined });
	const [canEdit, setCanEdit] = createSignal(start.viewed === undefined);
	const [people, setPeople] = createSignal<LivePerson[]>([]);
	return {
		read: { title, status, problem, ask, files, canEdit, people },
		write: { setTitle, setStatus, setProblem, setCanEdit, setPeople },
		setAsk,
		/** Shows how the files are doing, and says once that some are only on this device. */
		showFiles(next: FilesState) {
			if (next.problem !== undefined && next.problem !== files().problem)
				toastState.show(SHELL, `${title()}: ${next.problem}`, "error");
			setFiles((now) => (next.sending === undefined ? next : { ...now, sending: next.sending }));
		},
	};
}

export function createEntry(host: EntryHost, start: EntryStart): Entry {
	const { read, write, setAsk, showFiles } = createShown(start);
	const saver = new SessionSaver(host, { id: start.id, tool: start.tool.id }, showFiles, {
		origin: start.origin,
		shared: start.viewed?.shared,
	});
	let tellApp: TellApp | undefined;
	let latest = start.initial;
	const entry: Entry = {
		id: start.id,
		tool: start.tool,
		viewed: start.viewed,
		live: undefined,
		current: () => (entry.live === undefined ? latest : entry.live.current()),
		onScreen: () => latest,
		loaded: () => entry.live?.loaded(),
		follows: (tell) => {
			tellApp = tell;
			// A page that starts again says anew where the person is.
			entry.showPlace(null);
		},
		tell(change) {
			latest = change.state;
			tellApp?.change(change);
		},
		tellPeople: (people) => tellApp?.people(people),
		place: null,
		showPlace(place) {
			entry.place = place;
			entry.live?.showPlace(place);
		},
		...read,
		...write,
		file: (path) => saver.file(path).catch(() => null),
		connected: (next) => setAsk(() => next),
		pending: undefined,
		timer: undefined,
		uploading: Promise.resolve(),
		saver,
		save(state, named, version) {
			const given = named?.trim() ?? "";
			if (entry.live !== undefined || start.viewed !== undefined) {
				latest = state;
				entry.live?.save(state, given === "" ? read.title() : given, version);
				return;
			}
			if (given !== "") write.setTitle(given);
			latest = state;
			entry.pending = { state, title: read.title() };
			if (!host.signedIn()) {
				write.setStatus("unsaved");
				return;
			}
			write.setStatus("saving");
			clearTimeout(entry.timer);
			entry.timer = setTimeout(() => host.upload(entry), SAVE_DELAY_MS);
		},
	};
	return entry;
}
