import type { JsonValue } from "@openware/tool-sdk";
import { createScratch, fingerprint } from "./scratch.ts";
import type { SessionFile } from "./work-sessions.ts";

/** The files apps keep on this device, as saving a document needs them. */
export interface DeviceFiles {
	/** The paths of the files an app keeps here. */
	paths(tool: string): Promise<ReadonlySet<string>>;
	/** What a file holds, as its SHA-256 and its size. */
	fingerprint(tool: string, path: string): Promise<{ hash: string; size: number } | null>;
	read(tool: string, path: string): Promise<ArrayBuffer | null>;
	write(tool: string, path: string, data: ArrayBuffer): Promise<void>;
}

export const deviceFiles: DeviceFiles = {
	paths: async (tool) => new Set((await createScratch(tool).list()).map(({ path }) => path)),
	fingerprint: (tool, path) => fingerprint(tool, path),
	read: (tool, path) => createScratch(tool).read(path),
	write: (tool, path, data) => createScratch(tool).write(path, data),
};

/** The longest path a file in scratch storage can have. */
const LONGEST = 1024;

/**
 * Every text of a state that could be the path of a file, with the name to call the file by: the
 * `name` beside the path, as in `{"name": "beach.png", "scratch": "files/1f3a.png"}`, or the end
 * of the path.
 */
export function namedPaths(state: JsonValue): Map<string, string> {
	const found = new Map<string, string>();
	const note = (text: string, name = text.slice(text.lastIndexOf("/") + 1)): void => {
		if (text !== "" && text.length <= LONGEST && !found.has(text)) found.set(text, name);
	};
	const look = (value: JsonValue, name?: string): void => {
		if (typeof value === "string") note(value, name);
		if (value === null || typeof value !== "object") return;
		const beside = "name" in value && typeof value.name === "string" ? value.name : "";
		for (const item of Object.values(value)) look(item, beside === "" ? undefined : beside);
	};
	look(state);
	return found;
}

/**
 * Whether a file can be part of a document: its path has to hold the SHA-256 of what is in it. Other
 * people write in a shared document too, so a path in its state or its list of files can be one they
 * made up. By this an app's other files, such as its settings, are never sent with a document, and
 * none that comes with a document can take their place.
 */
export const belongsToDocument = ({ path, hash }: SessionFile): boolean => path.includes(hash);

/** What every path of a file in a document has. Others need no reading to be left out. */
const FINGERPRINT = /[0-9a-f]{64}/;

/** A file inside a document, with the name to call it by. */
export type NamedFile = SessionFile & { name: string };

/**
 * The files a state names that can be part of a document: those of this device, and those of `known`,
 * which the account has, that this device does not.
 */
export async function filesOf(
	device: DeviceFiles,
	tool: string,
	state: JsonValue,
	known: readonly SessionFile[],
): Promise<NamedFile[]> {
	const here = await device.paths(tool).catch(() => new Set<string>());
	const elsewhere = new Map(known.map((file) => [file.path, file]));
	const files: NamedFile[] = [];
	for (const [path, name] of namedPaths(state)) {
		if (!FINGERPRINT.test(path)) continue;
		const held = here.has(path) ? await device.fingerprint(tool, path) : null;
		const file = held === null ? elsewhere.get(path) : { path, ...held };
		if (file !== undefined && belongsToDocument(file)) files.push({ ...file, name });
	}
	return files;
}
