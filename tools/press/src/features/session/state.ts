import type { JsonValue } from "@openware/tool-sdk";
import type { HeadlessPlatform } from "@openware/tool-sdk/headless";
import { withoutCommonParts } from "../../model/common-parts.ts";
import {
	changesMade,
	currentDocument,
	documentFormat,
	documentName,
	fileSize,
	hasUnsavedChanges,
	isChanging,
	markUnsaved,
	openPackage,
	type SharedDocument,
	setProblem,
} from "../../model/document.ts";
import { withDropCapsJoined } from "../../model/drop-cap.ts";
import { isSpellingHidden } from "../../model/hidden-spelling.ts";
import { openDocument } from "../../model/open-document.ts";
import { type OfficePackage, readPart, withPart } from "../../model/package.ts";
import { partText } from "../../model/part-text.ts";
import { reuseElements } from "../../model/reuse-elements.ts";
import { holdView, sharedPackage } from "../../model/settled-package.ts";
import { withSingleHeaders } from "../../model/single-headers.ts";
import { storedName } from "../../model/stored-names.ts";
import { styleOptions } from "../../model/style-options.ts";
import { isTracking } from "../../model/tracking.ts";
import { view } from "../../model/view.ts";
import { type XmlElement, xmlText } from "../../model/xml.ts";
import { zoomChoice } from "../../model/zoom.ts";
import { t } from "../../text.ts";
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
/** Stops hearing of what other people change. */
let stopFollowing: () => void = () => undefined;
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

/** The document as the session's state holds it, with `pack` as its parts and `host` keeping its files. */
async function keptDocument(host: HeadlessPlatform, pack: OfficePackage) {
	const [name, format, isUnsaved] = [documentName(), documentFormat(), hasUnsavedChanges()];
	const parts = await keptParts(host, pack);
	return { name, format, hasUnsavedChanges: isUnsaved, size: fileSize(), parts };
}

/** Does something with the document once what is being saved is, and has the next saving wait for it. */
function inTurn<Result>(action: () => Promise<Result>): Promise<Result> {
	const done = saving.then(action);
	saving = done.then(
		() => undefined,
		() => undefined,
	);
	return done;
}

/** Whether the document is as it was when `then` told of it. */
function isAsAt(then: readonly unknown[]): boolean {
	return documentNow().every((each, index) => each === then[index]);
}

/** Saves the document in the session when it is not as it was saved last. The shell tells the user when that fails, and the next command tries again. */
async function saveChanges(): Promise<void> {
	if (platform === undefined || isAsAt(saved)) return;
	saved = documentNow();
	const title = documentName().slice(0, LONGEST_TITLE);
	try {
		await platform.session.save(await keptDocument(platform, sharedPackage()), { title });
	} catch {
		saved = [];
	}
}

/** Saves the document in the Openware session that Press runs in, after what is being saved. */
export function keepSession(): Promise<void> {
	return inTurn(saveChanges);
}

// Reopening

/** The bytes of a file in scratch storage, or none where this device does not hold it. */
async function fileBytes({ scratch }: HeadlessPlatform, file: KeptFile): Promise<Uint8Array> {
	const data = await scratch.read(file.scratch).catch(() => null);
	const bytes = new Uint8Array(data ?? new ArrayBuffer(0));
	keptFiles.set(bytes, file);
	return bytes;
}

/** The bytes of a part that a session kept. */
async function partBytes(host: HeadlessPlatform, part: KeptPart): Promise<Uint8Array> {
	return typeof part === "string" ? new TextEncoder().encode(part) : fileBytes(host, part);
}

/** Tells of the files of the document that this device does not hold. */
function tellMissing(missing: ReadonlySet<string>): void {
	if (missing.size === 0) return;
	setProblem([...missing].map((file) => t("problem.not-on-device", { file })).join(" "));
}

/** The package that a session kept, with the parts that `known` has already, and the names of the files that this device does not hold. */
async function readKept(
	host: HeadlessPlatform,
	kept: KeptDocument,
	known: ReadonlyMap<string, Part> = new Map(),
) {
	const parts = new Map<string, Part>();
	const missing = new Set<string>();
	for (const [path, part] of Object.entries(kept.parts)) {
		const held = known.get(path) ?? (await partBytes(host, part));
		if (typeof part !== "string" && held instanceof Uint8Array && held.length === 0) {
			missing.add(part.name);
		}
		parts.set(path, held);
	}
	const { main } = openDocument({ parts });
	return { pack: withoutCommonParts({ parts }, main), missing };
}

/** Opens the document that a session kept, and names the files of it that this device does not hold. */
async function reopenDocument(host: HeadlessPlatform, kept: KeptDocument): Promise<void> {
	const { pack, missing } = await readKept(host, kept);
	openPackage(kept.name, kept.format, pack, kept.size);
	if (kept.hasUnsavedChanges) markUnsaved();
	tellMissing(missing);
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
	stopFollowing();
	if (host === undefined) return;
	try {
		const state = await host.session.load();
		if (state !== null) {
			const kept = readSession(state);
			if (kept === undefined) throw new Error("The session holds no document");
			await reopenDocument(host, kept);
		}
		platform = host;
		holdView();
		saved = documentNow();
	} catch {
		setProblem(t("problem.cannot-reopen"));
	}
}

// Working together

/** The document as it was read for what others changed to be merged into it. */
interface ReadDocument {
	readonly state: KeptDocument;
	/** All that a change to it would change. */
	readonly now: readonly unknown[];
	/** The parts that the state tells of. */
	readonly pack: OfficePackage;
}

/** The parts that a merge left as they were read, which stay those of the open document. */
function partsLeft(read: ReadDocument, merged: KeptDocument): Map<string, Part> {
	const { pack: open } = currentDocument();
	const isLeft = (path: string) =>
		JSON.stringify(merged.parts[path]) === JSON.stringify(read.state.parts[path]);
	const left = [...read.pack.parts].filter(([path]) => isLeft(path));
	return new Map(left.map(([path, part]) => [path, open.parts.get(path) ?? part]));
}

/** Whether a part is a file with no text, such as a picture. */
function isFile(path: string, part: Part): boolean {
	return part instanceof Uint8Array && partText(path, part) === undefined;
}

/** A package with all that is as it was in the open document made of that one's elements. */
function withReusedElements(pack: OfficePackage): OfficePackage {
	const { pack: open } = currentDocument();
	const isChanged = ([path, part]: readonly [string, Part]) =>
		open.parts.has(path) && open.parts.get(path) !== part && !isFile(path, part);
	const changed = [...pack.parts].filter(isChanged).map(([path]) => path);
	return changed.reduce(
		(reused, path) =>
			withPart(reused, path, reuseElements(readPart(open, path), readPart(pack, path))),
		pack,
	);
}

/** What takes the document in as other people changed it. */
export interface Follower {
	/** Shows the document in place of the open one. */
	take(changed: SharedDocument): void;
	/** Lays it out, and does what else follows a change. */
	settle(): Promise<void>;
}

/** Shows what a merge made of the document that was read. False when that has changed since, or is changing. */
async function takeMerged(
	host: HeadlessPlatform,
	read: ReadDocument,
	merged: KeptDocument,
	take: Follower["take"],
): Promise<boolean> {
	const { pack, missing } = await readKept(host, merged, partsLeft(read, merged));
	if (isChanging() || !isAsAt(read.now)) return false;
	const joined = withDropCapsJoined(pack, openDocument(pack).main);
	const { name, format, hasUnsavedChanges: isUnsaved, size } = merged;
	const whole = withReusedElements(withSingleHeaders(openDocument(joined)));
	take({ name, format, hasUnsavedChanges: isUnsaved, size, pack: whole });
	holdView();
	tellMissing(missing);
	saved = documentNow();
	return true;
}

/** Has `follower` show what other people change in the document that the session keeps, from now on. */
export function followSession({ take, settle }: Follower): void {
	const host = platform;
	if (host === undefined) return;
	let read: ReadDocument | undefined;
	stopFollowing = host.session.follow({
		current: () =>
			inTurn(async () => {
				const [now, pack] = [documentNow(), sharedPackage()];
				const state = await keptDocument(host, pack);
				read = { state, now, pack };
				return { ...state };
			}),
		async apply(state: JsonValue) {
			const merged = readSession(state);
			if (merged === undefined || read === undefined) throw new Error("It is no document");
			const current = read;
			await changesMade();
			const isTaken = await inTurn(() => takeMerged(host, current, merged, take));
			if (isTaken) await settle();
			return isTaken;
		},
	});
}
