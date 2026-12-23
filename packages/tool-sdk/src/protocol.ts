import type {
	CloudFile,
	CloudListOptions,
	CloudSaveRequest,
	DialogRequest,
	DialogResult,
	FileOffer,
	JsonValue,
	OpenedCloudFile,
	OpenedFile,
	OpenOptions,
	PrintRequest,
	RenderJob,
	SaveRequest,
	ScratchEntry,
	ScratchUsage,
	SendResult,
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
	"session.state.load": { params: null; result: JsonValue | null };
	"session.state.save": { params: SessionSave; result: null };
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
	"session.state.load": "session.state",
	"session.state.save": "session.state",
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
}

export type EventName = keyof EventMap;

export interface EventMessage {
	type: "event";
	name: EventName;
	data: unknown;
}

export type ToolMessage = RequestMessage;
export type ShellMessage = ReadyMessage | ResponseMessage | EventMessage;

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

export function isShellMessage(value: unknown): value is ShellMessage {
	if (typeof value !== "object" || value === null) return false;
	const type = (value as Record<string, unknown>).type;
	return type === "ready" || type === "response" || type === "event";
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
