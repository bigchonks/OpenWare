import type { JsonValue } from "@openware/tool-sdk";
import type { HeadlessPlatform } from "@openware/tool-sdk/headless";
import { customSchemes, restoreCustomSchemes } from "../../model/custom-schemes.ts";
import {
	documentName,
	documentPackage,
	fileSize,
	hasFile,
	hasUnsavedChanges,
	markUnsaved,
	openPresentation,
	presentationNumber,
	type SharedPresentation,
	setProblem,
} from "../../model/document.ts";
import { notedFileName } from "../../model/file-names.ts";
import { titleSlidePackage } from "../../model/new-presentation.ts";
import type { OfficePackage } from "../../model/package.ts";
import { startPresentation } from "../../model/start-presentation.ts";
import { savedView, type View, view, withSavedView } from "../../model/view.ts";
import { writeXml, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { partText } from "./logic/part-text.ts";
import {
	type KeptFile,
	type KeptPart,
	type KeptPresentation,
	readKept,
} from "./logic/read-kept.ts";

type Part = Uint8Array | XmlElement;

/** All of the presentation that the session keeps. */
interface Snapshot {
	readonly pack: OfficePackage;
	readonly name: string;
	readonly view: View;
	readonly hasFile: boolean;
	readonly fileSize: number | null;
	readonly hasUnsavedChanges: boolean;
	readonly schemes: ReturnType<typeof customSchemes>;
}

/** A state that was made of the presentation, and what it was made of. */
interface Made {
	readonly snapshot: Snapshot;
	/** The snapshot's package with its view, whose parts the state holds. */
	readonly pack: OfficePackage;
	readonly parts: KeptPresentation["parts"];
}

/** The longest title that Openware takes for a session. */
const LONGEST_TITLE = 120;

/** Where the files of presentations are in scratch storage. */
const FILES_FOLDER = "presentation-files";

/** The folder of the parts that a presentation shows or plays. The others, such as its thumbnail, are not missed. */
const SHOWN_PARTS = "ppt/";

/** The views of a session that starts. */
const NORMAL_VIEWS = { own: "normal", remembered: "normal" } as const;

/** What the session is kept with, or undefined while nothing is kept. */
let platform: HeadlessPlatform | undefined;
/** What the session was last saved with, or undefined before the first time. */
let saved: Snapshot | undefined;
/** The parts the session was last saved with, as its state holds them. */
let savedParts: ReadonlyMap<Part, KeptPart> = new Map();
/** The files in scratch storage, by their bytes. A file that this device lacks stands under empty bytes of its own. */
let keptFiles = new WeakMap<Uint8Array, KeptFile>();
/** What the states given to `session.follow` were made of. */
let made = new WeakMap<object, Made>();
/** The view this person was in when the state was last taken over, and the one that the state remembers. Others may be in another one, so only a switch of view changes what it remembers. */
let views: { readonly own: View; readonly remembered: View } = NORMAL_VIEWS;
/** The number of the presentation that the tool starts with. */
let firstNumber = 0;
/** The saving under way, which the next one waits for. */
let saving: Promise<void> = Promise.resolve();

/** Keeps nothing from now on, as a session without a platform does. */
export function leaveSession(): void {
	platform = undefined;
	saved = undefined;
	savedParts = new Map();
	keptFiles = new WeakMap();
	made = new WeakMap();
	views = NORMAL_VIEWS;
	saving = Promise.resolve();
}

// Saving

/** The view that the session's state remembers. */
function rememberedView(): View {
	return view() === views.own ? views.remembered : view();
}

function snapshotNow(): Snapshot | undefined {
	const pack = documentPackage();
	if (pack === null) return undefined;
	return {
		pack,
		name: documentName(),
		view: rememberedView(),
		hasFile: hasFile(),
		fileSize: fileSize(),
		hasUnsavedChanges: hasUnsavedChanges(),
		schemes: customSchemes(),
	};
}

function isSameSnapshot(first: Snapshot, second: Snapshot): boolean {
	return (
		first.pack === second.pack &&
		first.name === second.name &&
		first.view === second.view &&
		first.hasFile === second.hasFile &&
		first.fileSize === second.fileSize &&
		first.hasUnsavedChanges === second.hasUnsavedChanges &&
		first.schemes === second.schemes
	);
}

/** Whether the presentation is the empty one that the tool started with. Keeping it would list a session for every start. */
function isUntouched(now: Snapshot): boolean {
	const isFirst = saved === undefined && presentationNumber() === firstNumber;
	return isFirst && !now.hasFile && !now.hasUnsavedChanges;
}

/** The path in scratch storage for a file: the same for the same bytes, so that sessions share it. */
async function scratchPath(path: string, bytes: Uint8Array): Promise<string> {
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.slice()));
	const name = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
	const [extension = ""] = /\.[a-z0-9]{1,8}$/i.exec(path) ?? [];
	return `${FILES_FOLDER}/${name}${extension.toLowerCase()}`;
}

/** The last step of a part's path, such as image1.png. */
function partName(path: string): string {
	return path.slice(path.lastIndexOf("/") + 1);
}

/** Writes a file of the presentation to scratch storage, once, and tells where it is. A problem says when there is no room for it. */
async function keepFile(
	{ scratch }: HeadlessPlatform,
	path: string,
	bytes: Uint8Array,
): Promise<KeptFile> {
	const known = keptFiles.get(bytes);
	if (known !== undefined) return known;
	const name = notedFileName(bytes) ?? partName(path);
	const file = { name, scratch: await scratchPath(path, bytes) };
	keptFiles.set(bytes, file);
	await scratch
		.write(file.scratch, bytes)
		.catch(() => setProblem(t("problem.not-kept", { file: name })));
	return file;
}

async function keepPart(host: HeadlessPlatform, path: string, part: Part): Promise<KeptPart> {
	if (!(part instanceof Uint8Array)) return new TextDecoder().decode(writeXml(part));
	return partText(path, part) ?? (await keepFile(host, path, part));
}

/** The parts of a package as the session's state holds them. Those it held before are taken over. */
async function keepParts(
	host: HeadlessPlatform,
	{ parts }: OfficePackage,
): Promise<KeptPresentation["parts"]> {
	const byPart = new Map<Part, KeptPart>();
	const byPath: [string, KeptPart][] = [];
	for (const [path, part] of parts) {
		const kept = savedParts.get(part) ?? (await keepPart(host, path, part));
		byPart.set(part, kept);
		byPath.push([path, kept]);
	}
	savedParts = byPart;
	return Object.fromEntries(byPath);
}

/** The state that a session is saved with for what it holds. */
async function stateOf(host: HeadlessPlatform, snapshot: Snapshot) {
	const { name, hasFile, fileSize, hasUnsavedChanges } = snapshot;
	const pack = withSavedView(snapshot.pack, snapshot.view);
	const parts = await keepParts(host, pack);
	const kept: KeptPresentation = { name, hasFile, fileSize, hasUnsavedChanges, parts };
	const { colours, fonts } = snapshot.schemes;
	const state = { ...kept, schemes: { colours: [...colours], fonts: [...fonts] } };
	made.set(state, { snapshot, pack, parts });
	return state;
}

async function saveSnapshot(host: HeadlessPlatform, now: Snapshot): Promise<void> {
	const title = now.name.slice(0, LONGEST_TITLE);
	await host.session.save(await stateOf(host, now), { title });
}

/** Saves the presentation unless the session holds it as it is. After a failure, which the shell tells of, the next command tries again. */
async function saveChanges(): Promise<void> {
	const now = snapshotNow();
	if (platform === undefined || now === undefined || isUntouched(now)) return;
	if (saved !== undefined && isSameSnapshot(saved, now)) return;
	const before = saved;
	saved = now;
	try {
		await saveSnapshot(platform, now);
	} catch {
		saved = before;
	}
}

/** Saves what changed in the presentation to the Openware session Slides runs in, once what is being saved is done. */
export function keepSession(): Promise<void> {
	saving = saving.then(saveChanges);
	return saving;
}

// Reopening

/** The bytes of a file in scratch storage, or none where this device lacks it. */
async function fileBytes({ scratch }: HeadlessPlatform, file: KeptFile): Promise<Uint8Array> {
	const data = await scratch.read(file.scratch).catch(() => null);
	const bytes = new Uint8Array(data ?? new ArrayBuffer(0));
	keptFiles.set(bytes, file);
	return bytes;
}

function isSamePart(one: KeptPart, other: KeptPart | undefined): boolean {
	if (typeof one === "string" || typeof other !== "object") return one === other;
	return one.scratch === other.scratch;
}

/** The package that a session kept, and the names of the files in it that this device lacks. The parts that are as in `known` are taken from there. */
async function readParts(
	host: HeadlessPlatform,
	kept: KeptPresentation["parts"],
	known?: Made,
): Promise<{ pack: OfficePackage; missing: ReadonlySet<string> }> {
	const parts = new Map<string, Part>();
	const missing = new Set<string>();
	for (const [path, part] of Object.entries(kept)) {
		const open = isSamePart(part, known?.parts[path]) ? known?.pack.parts.get(path) : undefined;
		if (open !== undefined) {
			parts.set(path, open);
			continue;
		}
		if (typeof part === "string") {
			parts.set(path, new TextEncoder().encode(part));
			continue;
		}
		const bytes = await fileBytes(host, part);
		parts.set(path, bytes);
		if (bytes.length === 0 && path.startsWith(SHOWN_PARTS)) missing.add(part.name);
	}
	return { pack: { parts }, missing };
}

/** What a session's state holds. Throws when that is no presentation. */
function heldBy(state: unknown) {
	const kept = readKept(state);
	if (kept === undefined) throw new Error("The session holds no presentation");
	return kept;
}

/** Tells of the files that this device lacks, if any. */
function tellMissing(missing: ReadonlySet<string>): void {
	if (missing.size === 0) return;
	setProblem([...missing].map((file) => t("problem.not-on-device", { file })).join(" "));
}

/** Opens the presentation that the session's state holds. Throws when it holds none. */
async function reopen(host: HeadlessPlatform, state: unknown): Promise<void> {
	const kept = heldBy(state);
	const { pack, missing } = await readParts(host, kept.parts);
	openPresentation(kept.name, pack, kept.hasFile ? { fileSize: kept.fileSize } : undefined);
	restoreCustomSchemes(kept.schemes);
	if (kept.hasUnsavedChanges) markUnsaved();
	views = { own: view(), remembered: view() };
	saved = snapshotNow();
	tellMissing(missing);
}

/**
 * Opens the presentation that the session was last saved with, if any, and keeps the session from
 * then on. One that cannot be opened stays as Openware has it: a new presentation starts, and
 * nothing is saved in its place. Tells whether the session is kept.
 */
export async function restoreSession(host: HeadlessPlatform): Promise<boolean> {
	leaveSession();
	firstNumber = presentationNumber() + 1;
	try {
		const state = await host.session.load();
		if (state !== null) await reopen(host, state);
		platform = host;
	} catch {
		startPresentation(titleSlidePackage());
		setProblem(t("problem.cannot-reopen"));
	}
	return platform !== undefined;
}

// Working together

/** The state that the session would be saved with now, or null while no presentation is open. */
export async function sessionState(): Promise<JsonValue> {
	const now = snapshotNow();
	return platform === undefined || now === undefined ? null : await stateOf(platform, now);
}

/** Whether the presentation is still as `sessionState` gave it in `state`. */
export function isStateNow(state: JsonValue): boolean {
	const [then, now] = [state === null ? undefined : made.get(Object(state)), snapshotNow()];
	return then !== undefined && now !== undefined && isSameSnapshot(then.snapshot, now);
}

/** What others and this person made of the presentation. */
export interface SharedState extends SharedPresentation {
	/** Notes that the presentation is shown as the state has it, and brings in what the state holds besides. */
	taken(): void;
}

/** Reads a state that others changed. The parts that are as in `current`, which `sessionState` gave, stay the same ones. */
export async function readShared(state: JsonValue, current: JsonValue): Promise<SharedState> {
	if (platform === undefined) throw new Error("The session is not kept");
	const kept = heldBy(state);
	const { pack, missing } = await readParts(platform, kept.parts, made.get(Object(current)));
	const { name, hasFile, fileSize, hasUnsavedChanges, schemes } = kept;
	const taken = () => {
		restoreCustomSchemes(schemes);
		views = { own: view(), remembered: savedView(pack) };
		saved = snapshotNow();
		tellMissing(missing);
	};
	return { name, pack, hasFile, fileSize, hasUnsavedChanges, taken };
}
