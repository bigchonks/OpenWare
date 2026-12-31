import { OpenwareError } from "./errors.ts";
import { createFollowing } from "./following.ts";
import { createMicrophone } from "./microphone.ts";
import { createPeople } from "./people.ts";
import type { Capability, ReadyMessage } from "./protocol.ts";
import type { Transport } from "./transport.ts";
import type {
	BinaryData,
	CloudFile,
	CloudListOptions,
	CloudSaveRequest,
	DialogRequest,
	FileOffer,
	FollowedDocument,
	HeardSound,
	JsonValue,
	Microphones,
	OpenedCloudFile,
	OpenedFile,
	OpenOptions,
	OtherPerson,
	PrintRequest,
	SaveRequest,
	ScratchEntry,
	ScratchUsage,
	SendResult,
	TelemetryProps,
	Theme,
	ToastKind,
	User,
} from "./types.ts";

export interface Openware {
	readonly toolId: string;
	readonly capabilities: readonly Capability[];
	has(capability: Capability): boolean;
	files: {
		open(options?: OpenOptions): Promise<OpenedFile[]>;
		save(request: SaveRequest): Promise<boolean>;
		/**
		 * Sends files the app made to another app, which opens with them: 1 to 50 files, each as
		 * `save` takes one. Openware finds the apps that open every file and asks the person
		 * which one when there is a choice. Nothing is saved on the way. Resolves with whether the
		 * files went, and the name of the app they went to.
		 */
		send(files: SaveRequest[]): Promise<SendResult>;
		/**
		 * Prints a PDF the app made: the browser's print dialog opens on it, where the person
		 * chooses the printer, the copies and the pages. Resolves once the dialog was asked for;
		 * no browser tells whether the person printed or cancelled.
		 */
		print(request: PrintRequest): Promise<void>;
		/**
		 * Hears when another app, or the Files page, hands this app files. Call `open` then, with
		 * the types the app takes and `multiple` when it takes several: it returns them at once,
		 * without the picker. An offer that arrived before any listener was there reaches the first
		 * one. Returns a function that stops listening.
		 */
		onOffered(listener: (file: FileOffer) => void): () => void;
	};
	scratch: {
		read(path: string): Promise<ArrayBuffer | null>;
		write(path: string, data: BinaryData): Promise<void>;
		delete(path: string): Promise<void>;
		list(): Promise<ScratchEntry[]>;
		usage(): Promise<ScratchUsage>;
	};
	/** Recording from a microphone (audio.record). Openware asks the person, and shows that the app records. */
	microphone: {
		/** The microphones there are. The person is asked nothing. */
		list(): Promise<Microphones>;
		/** Tells of every change to what `list` gives. Returns what ends it. */
		onChange(listener: (microphones: Microphones) => void): () => void;
		/**
		 * Records from the microphone called `name`, or from the one the browser uses. Resolves once
		 * it records, with what stops it. Rejects with CANCELLED when the person does not allow it,
		 * NOT_FOUND when there is no microphone, and UNAVAILABLE when it cannot be used. One
		 * recording runs at a time: another ends the one before. `ended` is called when it stops by itself.
		 */
		record(options: {
			name?: string;
			hear: (sound: HeardSound) => void;
			ended?: () => void;
		}): Promise<() => Promise<void>>;
	};
	ui: {
		theme(): Theme;
		onThemeChange(listener: (theme: Theme) => void): () => void;
		/** The code of the language the shell is shown in, such as `pt-BR`. A tool whose text comes
		 * from `createText` follows it without asking. */
		language(): string;
		onLanguageChange(listener: (language: string) => void): () => void;
		toast(message: string, kind?: ToastKind): Promise<void>;
		dialog(request: DialogRequest): Promise<boolean>;
	};
	telemetry: {
		event(name: string, props?: TelemetryProps): Promise<void>;
	};
	user: {
		current(): Promise<User | null>;
	};
	entitlements: {
		check(feature: string): Promise<boolean>;
	};
	cloud: {
		list(options?: CloudListOptions): Promise<CloudFile[]>;
		open(id?: string): Promise<OpenedCloudFile | null>;
		save(request: CloudSaveRequest): Promise<string>;
	};
	render: {
		submit(kind: string, input: BinaryData, options?: Record<string, JsonValue>): Promise<string>;
	};
	/**
	 * The state of the session the app runs in: a small JSON document that describes the work, which
	 * the shell keeps so that its sessions sidebar can reopen the session, for a signed-in person on
	 * any computer.
	 */
	session: {
		/** The state this session was last saved with, or null for a new session. Call it once, at start. */
		load(): Promise<JsonValue | null>;
		/**
		 * Saves the session's state. Call it whenever the work changes: the shell keeps the latest
		 * and uploads it after changes settle, so calling often is fine. Keep the state small and
		 * reference assets instead of embedding their bytes: a cloud file id from `cloud.save`, a
		 * scratch path or a file name. `title` names the session in the sidebar, for example the
		 * document's name.
		 */
		save(state: JsonValue, options?: { title?: string }): Promise<void>;
		/**
		 * Works on the document together with other people (session.live). When somebody changes it,
		 * the app is asked for its state, and gets back that state with the change in it to show.
		 * Call it once, after `load`. Go on calling `save` as before. Returns what ends it.
		 */
		follow(document: FollowedDocument): () => void;
		/**
		 * Tells the other people in the document where this person is: what they have selected, or the
		 * text cursor. `place` is up to the app, which gets it back on their side, and null is nowhere.
		 * Name things by what stays the same when others change the document, not by their position.
		 * Call it whenever it changes, after `save`. Nothing keeps it, and only people who can edit
		 * are shown.
		 */
		showPlace(place: JsonValue): void;
		/** Tells who else is in the document and where, now and whenever it changes. Returns what ends it. */
		onPeople(listener: (people: readonly OtherPerson[]) => void): () => void;
	};
}

const nothing = (): void => {};

function filesApi(transport: Transport): Openware["files"] {
	const listeners = new Set<(file: FileOffer) => void>();
	// An offer nobody has heard yet. The app's next open call settles it either way.
	let unheard: FileOffer | null = null;
	transport.on("files.offered", (file) => {
		if (listeners.size === 0) unheard = file;
		for (const listener of listeners) listener(file);
	});
	return {
		open: (options = {}) => {
			unheard = null;
			return transport.request("files.open", options);
		},
		save: async (request) => (await transport.request("files.save", request)).saved,
		send: (files) => transport.request("files.send", { files }),
		print: (request) => transport.request("files.print", request).then(nothing),
		onOffered: (listener) => {
			listeners.add(listener);
			const waiting = unheard;
			unheard = null;
			if (waiting !== null) {
				queueMicrotask(() => {
					if (listeners.has(listener)) listener(waiting);
				});
			}
			return () => listeners.delete(listener);
		},
	};
}

function scratchApi(transport: Transport): Openware["scratch"] {
	return {
		read: (path) => transport.request("storage.scratch.read", { path }),
		write: (path, data) => transport.request("storage.scratch.write", { path, data }).then(nothing),
		delete: (path) => transport.request("storage.scratch.delete", { path }).then(nothing),
		list: () => transport.request("storage.scratch.list", null),
		usage: () => transport.request("storage.scratch.usage", null),
	};
}

function uiApi(transport: Transport, ready: ReadyMessage): Openware["ui"] {
	let theme = ready.theme;
	let language = ready.language;
	transport.on("ui.language.changed", (next) => {
		language = next;
	});
	transport.on("ui.theme.changed", (next) => {
		theme = next;
	});
	return {
		theme: () => {
			if (theme === null) throw new OpenwareError("CAPABILITY_DENIED", "ui.theme is not declared");
			return theme;
		},
		onThemeChange: (listener) => transport.on("ui.theme.changed", listener),
		language: () => language,
		onLanguageChange: (listener) => transport.on("ui.language.changed", listener),
		toast: (message, kind) =>
			transport
				.request("ui.toast", kind === undefined ? { message } : { message, kind })
				.then(nothing),
		dialog: async (request) => (await transport.request("ui.dialog", request)).confirmed,
	};
}

function cloudApi(transport: Transport): Openware["cloud"] {
	return {
		list: (options = {}) => transport.request("cloud.list", options),
		open: (id) => transport.request("cloud.open", id === undefined ? {} : { id }),
		save: async (request) => (await transport.request("cloud.save", request)).id,
	};
}

function renderApi(transport: Transport): Openware["render"] {
	return {
		submit: async (kind, input, options) => {
			const params = options === undefined ? { kind, input } : { kind, input, options };
			return (await transport.request("render.submit", params)).jobId;
		},
	};
}

function sessionApi(transport: Transport): Openware["session"] {
	const { afterChanges, ...following } = createFollowing(transport);
	return {
		load: () => transport.request("session.state.load", null),
		...following,
		...createPeople(transport, afterChanges),
	};
}

export function createOpenware(transport: Transport, ready: ReadyMessage): Openware {
	const granted = new Set(ready.capabilities);
	return {
		toolId: ready.toolId,
		capabilities: [...ready.capabilities],
		has: (capability) => granted.has(capability),
		files: filesApi(transport),
		scratch: scratchApi(transport),
		microphone: createMicrophone(transport),
		ui: uiApi(transport, ready),
		telemetry: {
			event: (name, props) =>
				transport
					.request("telemetry.event", props === undefined ? { name } : { name, props })
					.then(nothing),
		},
		user: { current: () => transport.request("user.current", null) },
		entitlements: {
			check: async (feature) =>
				(await transport.request("entitlements.check", { feature })).allowed,
		},
		cloud: cloudApi(transport),
		render: renderApi(transport),
		session: sessionApi(transport),
	};
}
