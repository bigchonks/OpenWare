/** A part of the document that is a file in the tool's scratch storage. */
export type KeptFile = {
	/** The name that the user knows it by, such as photo.png. */
	readonly name: string;
	/** Its path in scratch storage. */
	readonly scratch: string;
};

/** A part as a session's state holds it: its text, or where its bytes are kept. */
export type KeptPart = string | KeptFile;

/** The types of file that a document is opened or saved as. */
const FORMATS = ["docx", "dotx", "txt", "md"] as const;

/** The document as a session's state holds it. */
export interface KeptDocument {
	readonly name: string;
	/** The type it was opened or saved as, or null for one never saved. */
	readonly format: (typeof FORMATS)[number] | null;
	readonly hasUnsavedChanges: boolean;
	/** The bytes of the file last opened or saved, or null where that is not known. */
	readonly size: number | null;
	readonly parts: Readonly<Record<string, KeptPart>>;
}

type Fields = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is Fields {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFormat(value: unknown): value is KeptDocument["format"] {
	return value === null || FORMATS.some((format) => format === value);
}

/**
 * The paths of documents' files in scratch storage, each by what it holds. Other people write in a
 * shared document, so a path in one may not lead to what else Press keeps there.
 */
const FILE_PATH = /^document-files\/[0-9a-f]{64}(?:\.[a-z0-9]{1,8})?$/;

function isPart(value: unknown): value is KeptPart {
	if (typeof value === "string") return true;
	if (!isRecord(value) || typeof value.name !== "string") return false;
	return typeof value.scratch === "string" && FILE_PATH.test(value.scratch);
}

function isParts(value: unknown): value is KeptDocument["parts"] {
	return isRecord(value) && Object.values(value).every(isPart);
}

/** Reads the state that a session was saved with, or undefined when it holds no document. */
export function readSession(state: unknown): KeptDocument | undefined {
	if (!isRecord(state)) return undefined;
	const { name, format, hasUnsavedChanges, size, parts } = state;
	if (typeof name !== "string" || typeof hasUnsavedChanges !== "boolean") return undefined;
	if (!isFormat(format) || !isParts(parts)) return undefined;
	return { name, format, hasUnsavedChanges, size: typeof size === "number" ? size : null, parts };
}
