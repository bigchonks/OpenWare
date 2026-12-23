import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { addSlide } from "../../model/add-slide.ts";
import { choice } from "../../model/arguments.ts";
import { type Command, type Commands, Question } from "../../model/command.ts";
import {
	currentPosition,
	documentName,
	documentPackage,
	hasUnsavedChanges,
	openPresentation,
	presentation,
	problem,
	setProblem,
	slides,
} from "../../model/document.ts";
import { newPresentationPackage } from "../../model/new-presentation.ts";
import { type OfficePackage, readPackage } from "../../model/package.ts";
import { readPresentation } from "../../model/presentation.ts";
import { t } from "../../text.ts";

/** How many presentations the session has started, which numbers the next one's name. */
let started = 0;

/** Starts the numbering of new presentations at Presentation1 again, as a new session does. */
export function resetNumbering(): void {
	started = 0;
}

/** What the Save changes? dialog asks. */
export function unsavedQuestion(): string {
	return t("unsaved.question", { file: documentName() });
}

/** A presentation holding one empty Title Slide. */
function firstPackage(): OfficePackage {
	const pack = newPresentationPackage();
	const layout = readPresentation(pack).masters[0]?.layouts[0];
	return layout === undefined ? pack : addSlide(pack, layout, 0).pack;
}

function startPresentation(): void {
	const pack = firstPackage();
	openPresentation(t("file.new-name", { number: started + 1 }), pack);
	started += 1;
}

function readFile({ name, bytes }: HeadlessFile): OfficePackage {
	try {
		const pack = readPackage(bytes);
		readPresentation(pack);
		return pack;
	} catch {
		throw new Error(t("problem.cannot-open", { file: name }));
	}
}

/** Opens a file in place of the open presentation. Throws, leaving that one as it was, when it is no presentation. */
export function openFile(file: HeadlessFile): void {
	openPresentation(file.name, readFile(file));
}

/** What the status bar's Status reads. */
export function statusText(): string {
	if (presentation() === null) return "";
	return t("status.slide", { slide: currentPosition() ?? 0, count: slides().length });
}

const newPresentation: Command = {
	run(args) {
		const unsaved = choice(args, "unsaved", { choices: ["discard", "cancel"], usual: undefined });
		if (hasUnsavedChanges()) {
			if (unsaved === undefined) throw new Question(unsavedQuestion());
			if (unsaved === "cancel") return;
		}
		startPresentation();
	},
};

/** What the interface's file actions work with. */
export interface Host {
	readonly openware: Openware;
	readonly session: HeadlessSession;
}

/** The files Slides opens for editing. */
const PRESENTATIONS = [".pptx", ".potx", ".ppsx"];

/** What goes on once the Save changes? dialog is answered, or null while it is closed. */
const [asked, setAsked] = createSignal<(() => Promise<unknown>) | null>(null);

export { asked };

/** Writes the presentation as File > Save does and hands the file to the user. Resolves with whether that worked. */
export async function saveFile({ openware, session }: Host): Promise<boolean> {
	try {
		const { name, bytes } = await session.save();
		return await openware.files.save({ name, data: bytes, type: "application/octet-stream" });
	} catch {
		if (problem() === null) setProblem(t("problem.cannot-save", { file: documentName() }));
		return false;
	}
}

/** Runs one of the interface's actions; the alert already shows any problem it met. */
async function attempt(action: () => Promise<unknown>): Promise<void> {
	await action().catch(() => undefined);
}

/** Answers the Save changes? dialog: saves first with save, and goes on with discard; cancel leaves everything as it is. */
export async function answerUnsaved(
	host: Host,
	reply: "save" | "discard" | "cancel",
): Promise<void> {
	const proceed = asked();
	setAsked(null);
	if (proceed === null || reply === "cancel") return;
	if (reply === "save" && !(await saveFile(host))) return;
	await attempt(proceed);
}

/** Starts a new presentation, as File > New does, asking first whether to save unsaved changes. */
export async function requestNew({ session }: Host): Promise<void> {
	try {
		await session.run("file.new");
	} catch (error) {
		if (!(error instanceof Question)) return;
		setAsked(() => () => session.run("file.new", { unsaved: "discard" }));
	}
}

async function chooseFile({ openware, session }: Host): Promise<void> {
	const [file] = await openware.files.open({ accept: PRESENTATIONS });
	if (file === undefined) return;
	await session.open([{ name: file.name, bytes: new Uint8Array(file.data) }]);
}

/** Opens a file the user chooses, as File > Open does, asking first whether to save unsaved changes. */
export async function requestOpen(host: Host): Promise<void> {
	if (hasUnsavedChanges()) setAsked(() => () => chooseFile(host));
	else await attempt(() => chooseFile(host));
}

/** Starts the interface: with a new presentation unless one is open, and opening what other apps offer. */
export function startWorkspace(host: Host): void {
	if (presentation() === null) void requestNew(host);
	host.openware.files.onOffered(() => void requestOpen(host));
}

const IMAGE_TYPES: Readonly<Record<string, string>> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	bmp: "image/bmp",
	webp: "image/webp",
	svg: "image/svg+xml",
};

const imageUrls = new WeakMap<Uint8Array, string>();

/** An address that shows the image at `path` in the open presentation, or undefined for a format browsers do not draw. */
export function imageUrl(path: string): string | undefined {
	const part = documentPackage()?.parts.get(path);
	const type = IMAGE_TYPES[path.split(".").at(-1)?.toLowerCase() ?? ""];
	if (!(part instanceof Uint8Array) || type === undefined) return undefined;
	const known = imageUrls.get(part);
	if (known !== undefined) return known;
	const url = URL.createObjectURL(new Blob([part.slice()], { type }));
	imageUrls.set(part, url);
	return url;
}

export const commands: Commands = { "file.new": newPresentation };
