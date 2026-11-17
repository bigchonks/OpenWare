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

export type Plan = "free" | "suite";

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

export type ThemeMode = "light" | "dark";

export interface Theme {
	mode: ThemeMode;
	tokens: Record<string, string>;
}
