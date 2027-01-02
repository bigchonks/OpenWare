import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import type { Command, Commands } from "../../model/command.ts";
import { hasUnsavedChanges, openPackage } from "../../model/document.ts";
import { startGridView } from "../../model/drawing-grid.ts";
import { fontVersion, loadedFonts } from "../../model/fonts.ts";
import { setFormattingMarks } from "../../model/formatting-marks.ts";
import { keptGrid, startedPackage } from "../../model/new-document-defaults.ts";
import { openDocument } from "../../model/open-document.ts";
import { contentTypeOf } from "../../model/package.ts";
import { readDocumentFile } from "../../model/read-document-file.ts";
import { restartNumbering, startDocument } from "../../model/start-document.ts";
import {
	askUnsaved,
	attempt,
	mayReplaceDocument,
	requestReplacing,
} from "../../model/unsaved-changes.ts";
import { t } from "../../text.ts";

/** Starts a session: with an empty document that the numbering of new ones does not count, no formatting marks, and the grid and guides of new documents. */
export function startSession(): void {
	restartNumbering();
	setFormattingMarks(false);
	openPackage(t("file.new-name", { number: 1 }), null, startedPackage());
	startGridView(keptGrid());
}

/** Opens a file in place of the document. Throws, leaving that one as it was, when it is no document. */
export function openFile(file: HeadlessFile): void {
	const pack = readDocumentFile(file);
	const type = contentTypeOf(pack, openDocument(pack).main);
	const format = type.includes(".template.") ? "dotx" : "docx";
	openPackage(file.name, format, pack, file.bytes.length);
}

const newDocument: Command = {
	run(args) {
		if (mayReplaceDocument(args)) startDocument(startedPackage());
	},
};

/** What the interface's file actions work with. */
export interface Host {
	readonly openware: Openware;
	readonly session: HeadlessSession;
}

/** The files Press opens. */
const DOCUMENTS = [".docx", ".dotx", ".txt", ".md"];

/** Starts a new document, as File > New does, asking first whether to save unsaved changes. */
export function requestNew({ session }: Host): Promise<void> {
	return requestReplacing(session, "file.new");
}

async function chooseFile({ openware, session }: Host): Promise<void> {
	const [file] = await openware.files.open({ accept: DOCUMENTS });
	if (file === undefined) return;
	await session.open([{ name: file.name, bytes: new Uint8Array(file.data) }]);
}

/** Opens a file the user chooses, as File > Open does, asking first whether to save unsaved changes. */
export async function requestOpen(host: Host): Promise<void> {
	if (hasUnsavedChanges()) askUnsaved(() => chooseFile(host));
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

export const commands: Commands = { "file.new": newDocument };
