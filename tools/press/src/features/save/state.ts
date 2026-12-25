import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, optionalText } from "../../model/arguments.ts";
import { withChangeIds } from "../../model/change-ids.ts";
import type { Arguments } from "../../model/command.ts";
import {
	currentDocument,
	type DocumentFormat,
	documentFormat,
	documentName,
	markSaved,
	problem,
	setProblem,
} from "../../model/document.ts";
import { withoutLostComments } from "../../model/edit-comments.ts";
import { withoutLostNotes } from "../../model/edit-notes.ts";
import { readInline } from "../../model/inline.ts";
import { contentTypeOf, withContentType, writePackage } from "../../model/package.ts";
import { shownZoom } from "../../model/shown-zoom.ts";
import { withTracking } from "../../model/tracking.ts";
import { withWorkingView } from "../../model/view.ts";
import { withZoom } from "../../model/zoom.ts";
import { t } from "../../text.ts";

/** The types a document is saved as, each with its main part's content type. */
const MAIN_TYPES: Readonly<Record<DocumentFormat, string>> = {
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
	dotx: "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml",
};

export const FORMATS: readonly DocumentFormat[] = ["docx", "dotx"];

const EXTENSION = /\.(docx|dotx)$/i;

/** The characters that a file's name cannot hold. */
const NOT_IN_NAMES = /[\\/:*?"<>|]/g;

const LONGEST_SUGGESTION = 60;

/** What Save As suggests for a document never saved: its first text, or its name. */
function suggestedName(): string {
	const texts = currentDocument().body.paragraphs.map(({ element }) => readInline(element).text);
	const first = texts.find((text) => text.trim() !== "") ?? "";
	const allowed = first
		.replace(NOT_IN_NAMES, "")
		.replace(/[\s\uFFFC]+/g, " ")
		.trim();
	return [...allowed].slice(0, LONGEST_SUGGESTION).join("").trim() || documentName();
}

/** The name and type that the Save As dialog opens with. */
export function suggestedFile(): { name: string; format: DocumentFormat } {
	const format = documentFormat();
	if (format === null) return { name: suggestedName(), format: "docx" };
	return { name: documentName().replace(EXTENSION, ""), format };
}

/** The name and type that options give, those left out as Save As suggests them. */
export function saveSettings(options: Arguments): { name: string; format: DocumentFormat } {
	const usual = suggestedFile();
	return {
		name: optionalText(options, "name") ?? usual.name,
		format: choice(options, "format", { choices: FORMATS, usual: usual.format }),
	};
}

/** Writes the document under its name and type, or the ones `options` give, which it keeps from then on. */
export function saveDocument(options: Arguments): HeadlessFile {
	const { name, format } = saveSettings(options);
	if (name.trim() === "") throw new Error(t("problem.empty-name"));
	if (name.search(NOT_IN_NAMES) >= 0) throw new Error(t("problem.illegal-name"));
	const document = currentDocument();
	const { main } = document;
	const commented = { ...document, pack: withoutLostComments(document) };
	const tracked = withTracking(withoutLostNotes(commented), main);
	const viewed = withWorkingView(withChangeIds(tracked), main);
	const pack = withZoom(viewed, main, shownZoom("print-layout").percent);
	const type = MAIN_TYPES[format];
	const typed = contentTypeOf(pack, main) === type ? pack : withContentType(pack, main, type);
	const file = `${name}.${format}`;
	const bytes = writePackage(typed);
	markSaved(file, format, typed);
	return { name: file, bytes };
}

/** What the interface saves files with. */
export interface Host {
	readonly openware: Openware;
	readonly session: HeadlessSession;
}

/** Whether the Save As dialog is open. */
const [savingAs, setSavingAs] = createSignal(false);
/** What goes on once the document is saved, as opening another one after Save changes? does. */
let afterSaving: (() => void) | undefined;

export { savingAs };

/** Opens the Save As dialog. */
export function openSaveAs(next?: () => void): void {
	afterSaving = next;
	setSavingAs(true);
}

/** Closes the Save As dialog without saving. */
export function closeSaveAs(): void {
	afterSaving = undefined;
	setSavingAs(false);
}

/** Writes the document and hands the file to the user. Resolves with whether that worked. */
async function writeFile({ openware, session }: Host, options?: Arguments): Promise<boolean> {
	try {
		const { name, bytes } = await session.save(options);
		return await openware.files.save({ name, data: bytes, type: "application/octet-stream" });
	} catch {
		if (problem() === null) setProblem(t("problem.cannot-save", { file: documentName() }));
		return false;
	}
}

/** Saves under the name and type chosen in the Save As dialog, which stays open on a problem. */
export async function saveAs(host: Host, options: Arguments): Promise<void> {
	const next = afterSaving;
	if (!(await writeFile(host, options))) return;
	closeSaveAs();
	next?.();
}

/** Saves the document as File > Save does, a document never saved through the Save As dialog, then goes on. */
export async function requestSave(host: Host, next?: () => void): Promise<void> {
	if (documentFormat() === null) openSaveAs(next);
	else if (await writeFile(host)) next?.();
}
