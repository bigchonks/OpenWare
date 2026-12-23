import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice } from "../../model/arguments.ts";
import { type Command, type Commands, Question } from "../../model/command.ts";
import {
	currentDocument,
	documentName,
	hasUnsavedChanges,
	openPackage,
} from "../../model/document.ts";
import { fontVersion, loadedFonts } from "../../model/fonts.ts";
import { setFormattingMarks } from "../../model/formatting-marks.ts";
import { newDocumentPackage } from "../../model/new-document.ts";
import { openDocument } from "../../model/open-document.ts";
import { contentTypeOf, type OfficePackage, readPackage } from "../../model/package.ts";
import { t } from "../../text.ts";

/** How many documents the session has started, which numbers the next one's name. */
let started = 0;

/** Starts a session: with an empty document that the numbering of new ones does not count, and no formatting marks. */
export function startSession(): void {
	started = 0;
	setFormattingMarks(false);
	openPackage(t("file.new-name", { number: 1 }), null, newDocumentPackage());
}

/** What the Save changes? dialog asks. */
export function unsavedQuestion(): string {
	return t("unsaved.question", { file: documentName() });
}

function readFile({ name, bytes }: HeadlessFile): OfficePackage {
	try {
		const pack = readPackage(bytes);
		const { body } = openDocument(pack);
		if (body.paragraphs.length === 0) throw new Error("It holds no paragraph");
		return pack;
	} catch {
		throw new Error(t("problem.cannot-open", { file: name }));
	}
}

/** Opens a file in place of the document. Throws, leaving that one as it was, when it is no document. */
export function openFile(file: HeadlessFile): void {
	const pack = readFile(file);
	const type = contentTypeOf(pack, openDocument(pack).main);
	openPackage(file.name, type.includes(".template.") ? "dotx" : "docx", pack);
}

const newDocument: Command = {
	run(args) {
		const unsaved = choice(args, "unsaved", { choices: ["discard", "cancel"], usual: undefined });
		if (hasUnsavedChanges()) {
			if (unsaved === undefined) throw new Question(unsavedQuestion());
			if (unsaved === "cancel") return;
		}
		started += 1;
		openPackage(t("file.new-name", { number: started }), null, newDocumentPackage());
	},
};

/** What the interface's file actions work with. */
export interface Host {
	readonly openware: Openware;
	readonly session: HeadlessSession;
}

/** The files Press opens. */
const DOCUMENTS = [".docx", ".dotx"];

/** What goes on once the Save changes? dialog is answered, or null while it is closed. */
const [asked, setAsked] = createSignal<(() => Promise<unknown>) | null>(null);

export { asked };

/** Runs one of the interface's actions; the alert already shows any problem it met. */
async function attempt(action: () => Promise<unknown>): Promise<void> {
	await action().catch(() => undefined);
}

/**
 * Answers the Save changes? dialog: `save` saves first and goes on with what it is given, discard
 * goes on at once, and cancel leaves everything as it is.
 */
export async function answerUnsaved(
	reply: "discard" | "cancel" | ((next: () => void) => Promise<void>),
): Promise<void> {
	const proceed = asked();
	setAsked(null);
	if (proceed === null || reply === "cancel") return;
	if (reply === "discard") await attempt(proceed);
	else await reply(() => void attempt(proceed));
}

/** Starts a new document, as File > New does, asking first whether to save unsaved changes. */
export async function requestNew({ session }: Host): Promise<void> {
	try {
		await session.run("file.new");
	} catch (error) {
		if (!(error instanceof Question)) return;
		setAsked(() => () => session.run("file.new", { unsaved: "discard" }));
	}
}

async function chooseFile({ openware, session }: Host): Promise<void> {
	const [file] = await openware.files.open({ accept: DOCUMENTS });
	if (file === undefined) return;
	await session.open([{ name: file.name, bytes: new Uint8Array(file.data) }]);
}

/** Opens a file the user chooses, as File > Open does, asking first whether to save unsaved changes. */
export async function requestOpen(host: Host): Promise<void> {
	if (hasUnsavedChanges()) setAsked(() => () => chooseFile(host));
	else await attempt(() => chooseFile(host));
}

const shownFonts = new Set<string>();

/** Gives the browser the fonts that the pages are measured with, to draw them with the same. */
export function showFonts(): void {
	fontVersion();
	for (const { family, bold, italic, bytes } of loadedFonts()) {
		const key = `${family} ${bold} ${italic}`;
		if (bytes === undefined || shownFonts.has(key)) continue;
		shownFonts.add(key);
		const descriptors = { weight: bold ? "bold" : "normal", style: italic ? "italic" : "normal" };
		document.fonts.add(new FontFace(family, bytes, descriptors));
	}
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

/** An address that shows the image at `path` in the document, or undefined for a format browsers do not draw. */
export function imageUrl(path: string): string | undefined {
	const part = currentDocument().pack.parts.get(path);
	const type = IMAGE_TYPES[path.split(".").at(-1)?.toLowerCase() ?? ""];
	if (!(part instanceof Uint8Array) || type === undefined) return undefined;
	const known = imageUrls.get(part);
	if (known !== undefined) return known;
	const url = URL.createObjectURL(new Blob([part.slice()], { type }));
	imageUrls.set(part, url);
	return url;
}

export const commands: Commands = { "file.new": newDocument };
