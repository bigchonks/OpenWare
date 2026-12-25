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
	readonly parts: Readonly<Record<string, KeptPart>>;
}

type Fields = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is Fields {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFormat(value: unknown): value is KeptDocument["format"] {
	return value === null || FORMATS.some((format) => format === value);
}

function isPart(value: unknown): value is KeptPart {
	if (typeof value === "string") return true;
	return isRecord(value) && typeof value.name === "string" && typeof value.scratch === "string";
}

function isParts(value: unknown): value is KeptDocument["parts"] {
	return isRecord(value) && Object.values(value).every(isPart);
}

/** Reads the state that a session was saved with, or undefined when it holds no document. */
export function readSession(state: unknown): KeptDocument | undefined {
	if (!isRecord(state)) return undefined;
	const { name, format, hasUnsavedChanges, parts } = state;
	if (typeof name !== "string" || typeof hasUnsavedChanges !== "boolean") return undefined;
	if (!isFormat(format) || !isParts(parts)) return undefined;
	return { name, format, hasUnsavedChanges, parts };
}
