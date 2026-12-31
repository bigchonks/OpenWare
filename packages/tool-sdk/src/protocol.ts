import type {
	AppCall,
	CloudFile,
	CloudListOptions,
	CloudSaveRequest,
	DialogRequest,
	DialogResult,
	FileOffer,
	HeardSound,
	JsonValue,
	Microphones,
	OpenedCloudFile,
	OpenedFile,
	OpenOptions,
	OtherPerson,
	PrintRequest,
	RenderJob,
	SaveRequest,
	ScratchEntry,
	ScratchUsage,
	SendResult,
	SessionChange,
	SessionSave,
	TelemetryEvent,
	Theme,
	ToastRequest,
	User,
} from "./types.ts";

export const PROTOCOL = "openware-bridge";
export const PROTOCOL_VERSION = 1;

export const CAPABILITIES = [
	"files.open",
	"files.save",
	"files.send",
	"files.print",
	"audio.record",
	"storage.scratch",
	"render.submit",
	"ui.theme",
	"ui.toast",
	"ui.dialog",
	"telemetry.event",
	"user.current",
	"entitlements.check",
	"cloud.list",
	"cloud.open",
	"cloud.save",
	"session.state",
	"session.live",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

export interface MethodMap {
	"files.open": { params: OpenOptions; result: OpenedFile[] };
	"files.save": { params: SaveRequest; result: { saved: boolean } };
	"files.send": { params: { files: SaveRequest[] }; result: SendResult };
	"files.print": { params: PrintRequest; result: null };
	"storage.scratch.read": { params: { path: string }; result: ArrayBuffer | null };
	"storage.scratch.write": { params: { path: string; data: SaveRequest["data"] }; result: null };
	"storage.scratch.delete": { params: { path: string }; result: null };
	"storage.scratch.list": { params: null; result: ScratchEntry[] };
	"storage.scratch.usage": { params: null; result: ScratchUsage };
	"ui.toast": { params: ToastRequest; result: null };
	"ui.dialog": { params: DialogRequest; result: DialogResult };
	"telemetry.event": { params: TelemetryEvent; result: null };
	"user.current": { params: null; result: User | null };
	"entitlements.check": { params: { feature: string }; result: { allowed: boolean } };
	"cloud.list": { params: CloudListOptions; result: CloudFile[] };
	"cloud.open": { params: { id?: string }; result: OpenedCloudFile | null };
	"cloud.save": { params: CloudSaveRequest; result: { id: string } };
	"render.submit": { params: RenderJob; result: { jobId: string } };
	"audio.record.microphones": { params: null; result: Microphones };
	"audio.record.start": { params: { microphone?: string }; result: null };
	"audio.record.stop": { params: null; result: null };
	"session.state.load": { params: null; result: JsonValue | null };
	"session.state.save": { params: SessionSave; result: null };
	"session.place.show": { params: { place: JsonValue }; result: null };
}

export type Method = keyof MethodMap;
export type Params<M extends Method> = MethodMap[M]["params"];
export type Result<M extends Method> = MethodMap[M]["result"];

export const METHOD_CAPABILITY: Readonly<Record<Method, Capability>> = {
	"files.open": "files.open",
	"files.save": "files.save",
	"files.send": "files.send",
	"files.print": "files.print",
	"storage.scratch.read": "storage.scratch",
	"storage.scratch.write": "storage.scratch",
	"storage.scratch.delete": "storage.scratch",
	"storage.scratch.list": "storage.scratch",
	"storage.scratch.usage": "storage.scratch",
	"ui.toast": "ui.toast",
	"ui.dialog": "ui.dialog",
	"telemetry.event": "telemetry.event",
	"user.current": "user.current",
	"entitlements.check": "entitlements.check",
	"cloud.list": "cloud.list",
	"cloud.open": "cloud.open",
	"cloud.save": "cloud.save",
	"render.submit": "render.submit",
	"audio.record.microphones": "audio.record",
	"audio.record.start": "audio.record",
	"audio.record.stop": "audio.record",
	"session.state.load": "session.state",
	"session.state.save": "session.state",
	"session.place.show": "session.live",
};

export const METHODS = Object.keys(METHOD_CAPABILITY) as Method[];

/**
 * The scratch files one tool may keep. Writing one more fails with QUOTA_EXCEEDED; replacing or
 * deleting a file always works.
 */
export const SCRATCH_MAX_FILES = 2000;

export const ERROR_CODES = [
	"CAPABILITY_DENIED",
	"INVALID_REQUEST",
	"CANCELLED",
	"NOT_FOUND",
	"QUOTA_EXCEEDED",
	"UNAVAILABLE",
	"TIMEOUT",
	"INTERNAL",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface WireError {
	code: ErrorCode;
	message: string;
}

/** Sent by the tool to its parent window, with a MessagePort transferred. */
export interface ConnectMessage {
	protocol: typeof PROTOCOL;
	version: number;
	type: "connect";
	/** The page answers the shell's calls (CallMessage). Pages built before there were any leave it out. */
	calls?: true;
}

export interface ReadyMessage {
	type: "ready";
	version: number;
	toolId: string;
	capabilities: Capability[];
	theme: Theme | null;
	/** The language the shell is shown in: the code of one of Openware's languages. */
	language: string;
}

export interface RequestMessage {
	type: "request";
	id: number;
	method: string;
	params: unknown;
}

export type ResponseMessage =
	| { type: "response"; id: number; ok: true; result: unknown }
	| { type: "response"; id: number; ok: false; error: WireError };

export interface EventMap {
	"ui.theme.changed": Theme;
	"ui.language.changed": string;
	/** Another app, or the Files page, handed the app a file. Sent to apps that declare files.open. */
	"files.offered": FileOffer;
	/** What the microphone heard, while the app records. The audio events go to apps that declare audio.record. */
	"audio.heard": HeardSound;
	/** The microphone stopped by itself, as when it is unplugged. */
	"audio.record.ended": null;
	/** A microphone came or went, or the browser names them now. */
	"audio.microphones.changed": Microphones;
	/** The document shared with other people changed. Sent to apps that declare session.live. */
	"session.state.changed": SessionChange;
	/** Who else is in the shared document, and where. Sent to apps that declare session.live. */
	"session.people.changed": OtherPerson[];
}

export type EventName = keyof EventMap;

export interface EventMessage {
	type: "event";
	name: EventName;
	data: unknown;
}

/**
 * What the shell's assistant asks of the app for the person: to list and describe the app's
 * commands, to run one, to read the state, and to open and save files. The SDK answers from the
 * session the app's interface uses, so an app does nothing for it.
 */
export interface CallMessage {
	type: "call";
	id: number;
	call: AppCall;
}

/** The app's answer to a call: a file for `save`, text for every other. */
export type AnswerMessage =
	| { type: "answer"; id: number; ok: true; result: string | { name: string; bytes: Uint8Array } }
	| { type: "answer"; id: number; ok: false; error: string };

export type ToolMessage = RequestMessage | AnswerMessage;
export type ShellMessage = ReadyMessage | ResponseMessage | EventMessage | CallMessage;

export function isCapability(value: unknown): value is Capability {
	return typeof value === "string" && (CAPABILITIES as readonly string[]).includes(value);
}

export function isMethod(value: unknown): value is Method {
	return typeof value === "string" && Object.hasOwn(METHOD_CAPABILITY, value);
}

export function isConnectMessage(value: unknown): value is ConnectMessage {
	if (typeof value !== "object" || value === null) return false;
	const message = value as Record<string, unknown>;
	return message.protocol === PROTOCOL && message.type === "connect";
}

export function isRequestMessage(value: unknown): value is RequestMessage {
	if (typeof value !== "object" || value === null) return false;
	const message = value as Record<string, unknown>;
	return (
		message.type === "request" &&
		Number.isSafeInteger(message.id) &&
		typeof message.method === "string"
	);
}

export function isAnswerMessage(value: unknown): value is AnswerMessage {
	if (typeof value !== "object" || value === null) return false;
	const message = value as Record<string, unknown>;
	if (message.type !== "answer" || !Number.isSafeInteger(message.id)) return false;
	if (message.ok !== true) return typeof message.error === "string";
	const { result } = message;
	if (typeof result === "string") return true;
	const file = result as { name?: unknown; bytes?: unknown } | null;
	return (
		typeof file === "object" && typeof file?.name === "string" && file.bytes instanceof Uint8Array
	);
}

export function isShellMessage(value: unknown): value is ShellMessage {
	if (typeof value !== "object" || value === null) return false;
	const type = (value as Record<string, unknown>).type;
	return type === "ready" || type === "response" || type === "event" || type === "call";
}

export { accepts } from "./accept.ts";
export { byteLength, isBinaryData, isPdf, NOT_A_PDF, toArrayBuffer } from "./binary.ts";
export {
	createDispatcher,
	type Dispatcher,
	type DispatcherOptions,
	type DispatchOutcome,
	type Handler,
	type Handlers,
} from "./dispatch.ts";
export type * from "./types.ts";
export { validateParams } from "./validate.ts";
