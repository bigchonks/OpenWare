import type { HeadlessPlatform } from "@openware/tool-sdk/headless";
import {
	currentDocument,
	documentFormat,
	documentName,
	hasUnsavedChanges,
	markUnsaved,
	openPackage,
	setProblem,
} from "../../model/document.ts";
import { isSpellingHidden } from "../../model/hidden-spelling.ts";
import type { OfficePackage } from "../../model/package.ts";
import { settledPackage } from "../../model/settled-package.ts";
import { storedName } from "../../model/stored-names.ts";
import { styleOptions } from "../../model/style-options.ts";
import { isTracking } from "../../model/tracking.ts";
import { view } from "../../model/view.ts";
import { type XmlElement, xmlText } from "../../model/xml.ts";
import { zoomChoice } from "../../model/zoom.ts";
import { t } from "../../text.ts";
import { partText } from "./logic/part-text.ts";
import {
	type KeptDocument,
	type KeptFile,
	type KeptPart,
	readSession,
} from "./logic/read-session.ts";

type Part = Uint8Array | XmlElement;

/** The longest title that Openware takes for a session. */
const LONGEST_TITLE = 120;

/** What Openware keeps the session with, or undefined while nothing is kept. */
let platform: HeadlessPlatform | undefined;
/** What the session was last saved with, to tell whether there is anything new. */
let saved: readonly unknown[] = [];
/** The parts that the session was last saved with, as its state holds them. */
let savedParts: ReadonlyMap<Part, KeptPart> = new Map();
/** Where the files of the document are in scratch storage, by their bytes; one that this device does not hold has none. */
let keptFiles = new WeakMap<Uint8Array, KeptFile>();
/** The saving under way, which the next one waits for. */
let saving: Promise<void> = Promise.resolve();

// Saving

/** All that a change is saved for. */
function documentNow(): readonly unknown[] {
	const { pack } = currentDocument();
	const shown = [view(), zoomChoice("print-layout"), styleOptions(), isSpellingHidden()];
	return [pack, documentName(), documentFormat(), hasUnsavedChanges(), isTracking(), ...shown];
}

/** The path in scratch storage for a file: the same for the same bytes, so that sessions share it. */
async function scratchPath(path: string, bytes: Uint8Array): Promise<string> {
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.slice()));
	const name = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
	const [extension = ""] = /\.[a-z0-9]{1,8}$/i.exec(path) ?? [];
	return `document-files/${name}${extension.toLowerCase()}`;
}

/** Keeps a file of the document in scratch storage once, and tells where. */
async function keepFile(
	{ scratch }: HeadlessPlatform,
	path: string,
	bytes: Uint8Array,
): Promise<KeptFile> {
	const known = keptFiles.get(bytes);
	if (known !== undefined) return known;
	const name = storedName(bytes) ?? path.split("/").at(-1) ?? path;
	const file = { name, scratch: await scratchPath(path, bytes) };
	keptFiles.set(bytes, file);
	await scratch
		.write(file.scratch, bytes)
		.catch(() => setProblem(t("problem.not-kept", { file: name })));
	return file;
}

/** A part as the session's state holds it. */
async function keptPart(host: HeadlessPlatform, path: string, part: Part): Promise<KeptPart> {
	if (!(part instanceof Uint8Array)) return xmlText(part);
	return partText(path, part) ?? keepFile(host, path, part);
}

/** The parts of a package as the session's state holds them, those that it held before as they were. */
async function keptParts(
	host: HeadlessPlatform,
	{ parts }: OfficePackage,
): Promise<Record<string, KeptPart>> {
	const kept = new Map<Part, KeptPart>();
	const byPath: [string, KeptPart][] = [];
	for (const [path, part] of parts) {
		const held = savedParts.get(part) ?? (await keptPart(host, path, part));
		kept.set(part, held);
		byPath.push([path, held]);
	}
	savedParts = kept;
	return Object.fromEntries(byPath);
}

/** Saves the document in the session when it is not as it was saved last. The shell tells the user when that fails, and the next command tries again. */
async function saveChanges(): Promise<void> {
	const now = documentNow();
	if (platform === undefined || now.every((each, index) => each === saved[index])) return;
	saved = now;
	const [name, format, isUnsaved] = [documentName(), documentFormat(), hasUnsavedChanges()];
	try {
		const parts = await keptParts(platform, settledPackage());
		const kept = { name, format, hasUnsavedChanges: isUnsaved, parts };
		const title = name.slice(0, LONGEST_TITLE);
		await platform.session.save(kept, { title });
	} catch {
		saved = [];
	}
}

/** Saves the document in the Openware session that Press runs in, after what is being saved. */
export function keepSession(): Promise<void> {
	saving = saving.then(saveChanges);
	return saving;
}

// Reopening

/** The bytes of a file in scratch storage, or none where this device does not hold it. */
async function fileBytes({ scratch }: HeadlessPlatform, file: KeptFile): Promise<Uint8Array> {
	const data = await scratch.read(file.scratch).catch(() => null);
	const bytes = new Uint8Array(data ?? new ArrayBuffer(0));
	keptFiles.set(bytes, file);
	return bytes;
}

/** Opens the document that a session kept, and names the files of it that this device does not hold. */
async function reopenDocument(host: HeadlessPlatform, kept: KeptDocument): Promise<void> {
	const parts = new Map<string, Uint8Array>();
	const missing = new Set<string>();
	for (const [path, part] of Object.entries(kept.parts)) {
		const isText = typeof part === "string";
		const bytes = isText ? new TextEncoder().encode(part) : await fileBytes(host, part);
		if (!isText && bytes.length === 0) missing.add(part.name);
		parts.set(path, bytes);
	}
	openPackage(kept.name, kept.format, { parts });
	if (kept.hasUnsavedChanges) markUnsaved();
	if (missing.size === 0) return;
	setProblem([...missing].map((file) => t("problem.not-on-device", { file })).join(" "));
}

/**
 * Has the session kept with `host` from now on, and opens the document that it was last saved with.
 * One that cannot be opened stays as Openware has it, so nothing is saved in its place.
 */
export async function restoreSession(host: HeadlessPlatform | undefined): Promise<void> {
	platform = undefined;
	savedParts = new Map();
	keptFiles = new WeakMap();
	saving = Promise.resolve();
	if (host === undefined) return;
	try {
		const state = await host.session.load();
		if (state !== null) {
			const kept = readSession(state);
			if (kept === undefined) throw new Error("The session holds no document");
			await reopenDocument(host, kept);
		}
		platform = host;
		saved = documentNow();
	} catch {
		setProblem(t("problem.cannot-reopen"));
	}
}
