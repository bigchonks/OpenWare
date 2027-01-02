export type BinaryData = ArrayBuffer | Uint8Array | Blob;

export type JsonValue =
	| string
	| number
	| boolean
	| null
	| JsonValue[]
	| { [key: string]: JsonValue };

export interface OpenOptions {
	/** File extensions (".pdf"), MIME types ("application/pdf") or type families ("image/*"). */
	accept?: string[];
	multiple?: boolean;
}

/**
 * A file that waits for the app, which its next files.open call returns without the picker. When
 * several files wait, this is the first, and `count` says how many there are.
 */
export interface FileOffer {
	name: string;
	type: string;
	count?: number;
}

export interface OpenedFile {
	name: string;
	type: string;
	size: number;
	lastModified: number;
	data: ArrayBuffer;
}

export interface SaveRequest {
	name: string;
	data: BinaryData;
	type?: string;
}

/** A PDF to print. Every page prints at its own size. */
export interface PrintRequest {
	/** The document's name, such as `report.pdf`: what the print job is called. */
	name: string;
	data: BinaryData;
}

/** What files.send answers: whether the files went to another app, and that app's name. */
export interface SendResult {
	sent: boolean;
	/** The app the files went to, or null when the person cancelled or no app opens the files. */
	app: string | null;
}

export interface ScratchEntry {
	path: string;
	size: number;
}

export interface ScratchUsage {
	used: number;
	quota: number;
}

export type ToastKind = "info" | "success" | "error";

export interface ToastRequest {
	message: string;
	kind?: ToastKind;
}

export interface DialogRequest {
	title: string;
	message: string;
	confirmLabel?: string;
	cancelLabel?: string;
	tone?: "default" | "danger";
}

export interface DialogResult {
	confirmed: boolean;
}

export type TelemetryProps = Record<string, string | number | boolean>;

export interface TelemetryEvent {
	name: string;
	props?: TelemetryProps;
}

export type Plan = "free" | "openware";

export interface User {
	id: string;
	displayName: string;
	plan: Plan;
}

export interface CloudFile {
	id: string;
	name: string;
	type: string;
	size: number;
	modifiedAt: number;
}

export interface OpenedCloudFile extends CloudFile {
	data: ArrayBuffer;
}

export interface CloudListOptions {
	/** Lists only matching files. Entries are written as for `files.open`. */
	accept?: string[];
}

export interface CloudSaveRequest {
	name: string;
	data: BinaryData;
	type?: string;
	/** Overwrites an existing file when set. */
	id?: string;
}

export interface RenderJob {
	kind: string;
	input: BinaryData;
	options?: Record<string, JsonValue>;
}

/** What session.state.save hands the shell: the session's state, and its name in the sessions sidebar. */
export interface SessionSave {
	state: JsonValue;
	/** 1 to 120 characters, not counting spaces at either end, such as the document's name. */
	title?: string;
	/** The version of the shared document that the state was made from. The SDK gives it. */
	version?: number;
}

/** What session.state.changed tells an app of the document it shares with other people. */
export interface SessionChange {
	/** Rises with every change anyone makes. */
	version: number;
	/** The document as it is for everyone. */
	state: JsonValue;
	/** Whether this is the app's own save, taken in as it was. */
	own: boolean;
	/** What the state was made from, where the app does not know it, as when sharing begins. */
	base?: JsonValue;
	/** The person can only view the document, so the state takes the place of what they changed. */
	viewing?: true;
}

/** How an app takes in what other people change in its document (session.follow). */
export interface FollowedDocument {
	/** The document's state as it is now, as the app would save it. */
	current(): JsonValue | Promise<JsonValue>;
	/**
	 * Shows `state` in place of the document and leaves the person where they are: the selection,
	 * the scroll position and what they are typing. It is one change that Undo does not count.
	 * `state` has everything that `current` had. Answers true, or false when the document
	 * changed since `current` was read, and is then asked again with what is new in it too.
	 */
	apply(state: JsonValue, current: JsonValue): boolean | Promise<boolean>;
}

/** The microphones a person can record from. */
export interface Microphones {
	/**
	 * Their names, the one the browser uses first. A browser names them once the person let
	 * Openware record. Before, there is one called Microphone when the computer has any.
	 */
	names: string[];
	/** The frames a second they are heard at. */
	rate: number;
}

/** A piece of sound a microphone heard. */
export interface HeardSound {
	/** Samples from -1 to 1 of two channels, one after another. A microphone with one is in both. */
	samples: Float32Array;
	/** When it was heard, in seconds after recording began. */
	at: number;
}

/** Somebody else who can change the document and has it open now (session.onPeople). */
export interface OtherPerson {
	/** One for each page that is open, for as long as it is. */
	id: string;
	name: string;
	/** A CSS colour that nobody else in the document has, the one of their initials in Openware's bar. White text reads on it. */
	colour: string;
	/** Where they are, as their copy of the app gave it to `session.showPlace`, or null when it is nowhere. */
	place: JsonValue;
}

/** One thing the shell's assistant asks of an app, as its MCP server is asked (docs/agents.md). */
export type AppCall =
	/** What the app is for, and its save options. */
	| { op: "about" }
	/** The commands this build has, those with every word of `search` in their id or summary. */
	| { op: "commands"; search?: string }
	| { op: "describe"; commands: string[] }
	/** `files` takes the place of the argument of that name. */
	| { op: "run"; command: string; args?: Record<string, unknown>; files?: AppFile[] }
	/** The document in words, from the part `from` on, or only what changed since it was last read. */
	| { op: "read"; from?: number; changed?: boolean }
	/** The state, or the part a path of keys and indices leads to. */
	| { op: "state"; path?: (string | number)[] }
	| { op: "open"; files: AppFile[] }
	| { op: "save"; options?: Record<string, unknown> };

export interface AppFile {
	name: string;
	bytes: Uint8Array;
}

export type ThemeMode = "light" | "dark";

export interface Theme {
	mode: ThemeMode;
	tokens: Record<string, string>;
}
