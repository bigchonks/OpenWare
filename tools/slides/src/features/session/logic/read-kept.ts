/** A part of the presentation that is a file in the tool's scratch storage. */
export type KeptFile = {
	/** The name the person knows it by, such as photo.png. */
	readonly name: string;
	/** Its path in scratch storage. */
	readonly scratch: string;
};

/** A part as the session's state holds it: its text, or the file that has its bytes. */
export type KeptPart = string | KeptFile;

/** The presentation as the session's state holds it. */
export type KeptPresentation = {
	readonly name: string;
	/** Whether it is a file: one it was opened from or saved as. */
	readonly hasFile: boolean;
	/** The size of that file in bytes, or null where it is not known. */
	readonly fileSize: number | null;
	readonly hasUnsavedChanges: boolean;
	/** The parts of its package, by path. */
	readonly parts: Readonly<Record<string, KeptPart>>;
};

/** What a session's state holds. */
type Kept = KeptPresentation & {
	/** The colour and font schemes that a person made, not read yet. A state from before there were any has none. */
	readonly schemes: unknown;
};

type Fields = Readonly<Record<string, unknown>>;

function isFields(value: unknown): value is Fields {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The paths of presentations' files in scratch storage, each by what it holds. Other people write in
 * a shared presentation, so a path in one may not lead to what else Slides keeps there.
 */
const FILE_PATH = /^presentation-files\/[0-9a-f]{64}(?:\.[a-z0-9]{1,8})?$/;

function isPart(value: unknown): value is KeptPart {
	if (typeof value === "string") return true;
	if (!isFields(value) || typeof value.name !== "string") return false;
	return typeof value.scratch === "string" && FILE_PATH.test(value.scratch);
}

function isParts(value: unknown): value is KeptPresentation["parts"] {
	return isFields(value) && Object.values(value).every(isPart);
}

/** Reads the state a session was saved with. Gives undefined when it holds no presentation. */
export function readKept(state: unknown): Kept | undefined {
	if (!isFields(state)) return undefined;
	const { name, hasFile, fileSize, hasUnsavedChanges, parts, schemes } = state;
	if (typeof name !== "string" || !isParts(parts)) return undefined;
	if (typeof hasFile !== "boolean" || typeof hasUnsavedChanges !== "boolean") return undefined;
	return {
		name,
		hasFile,
		fileSize: typeof fileSize === "number" ? fileSize : null,
		hasUnsavedChanges,
		parts,
		schemes,
	};
}
