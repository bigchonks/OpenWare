import { PDFDocument } from "pdf-lib";
import { withNotesPage } from "./change-notes.ts";
import { commentThreads } from "./comment-threads.ts";
import { documentProperties } from "./document-properties.ts";
import type { OfficePackage } from "./package.ts";
import { findPart } from "./package.ts";
import { PdfCanvas } from "./pdf-canvas.ts";
import { PdfResources } from "./pdf-resources.ts";
import type { Sheet } from "./pdf-sheet.ts";
import { type HandoutLayout, handoutSheets, notesSheets, slideSheets } from "./pdf-slide-sheets.ts";
import { PdfTags } from "./pdf-tags.ts";
import { commentSheets, outlineSheets } from "./pdf-written-sheets.ts";
import { mainPart, type Presentation, readPresentation } from "./presentation.ts";
import { findChild } from "./xml.ts";

/** What a PDF of a presentation holds: its slides one by one, on handouts or with their notes, or its outline. */
export const PDF_CONTENTS = ["slides", "handouts", "notes", "outline"] as const;
type PdfContents = (typeof PDF_CONTENTS)[number];

/** How a presentation is laid out as a PDF. */
export interface PdfOptions extends HandoutLayout {
	/** The positions of the slides it holds, from 1. */
	readonly positions: readonly number[];
	readonly what: PdfContents;
	/** Whether a thin border goes round each slide. */
	readonly frame: boolean;
	/** Whether pages that list the comments follow the slides that have any. */
	readonly comments: boolean;
	/** Whether it tells the presentation's title, author, subject and tags. */
	readonly properties: boolean;
	/** Whether it tells assistive technologies what its parts are. */
	readonly tags: boolean;
}

/** Told after each page how many of all are drawn. Rejecting stops the PDF. */
export type PageProgress = (drawn: number, total: number) => Promise<void>;

/** The package with a notes page for every slide, as the notes master lays it out. */
function withNotesPages(pack: OfficePackage): OfficePackage {
	return readPresentation(pack).slides.reduce(
		(current, slide) => withNotesPage(current, slide.path).pack,
		pack,
	);
}

/** The pages without those of comments. */
async function contentSheets(presentation: Presentation, options: PdfOptions): Promise<Sheet[]> {
	const { size, notesSize } = presentation;
	const listed = options.positions.flatMap((position) => {
		const slide = presentation.slides[position - 1];
		return slide === undefined ? [] : [{ slide, position }];
	});
	const slides = listed.map(({ slide }) => slide);
	const look = { size, hasFrame: options.frame };
	switch (options.what) {
		case "outline":
			return outlineSheets(listed, notesSize);
		case "notes":
			return notesSheets(slides, look, notesSize);
		case "handouts":
			return handoutSheets(slides, look, options, notesSize);
		default:
			return slideSheets(slides, look);
	}
}

/** A page followed by those that list the comments on its slides. */
async function withComments(
	pack: OfficePackage,
	{ slides }: Presentation,
	sheet: Sheet,
): Promise<Sheet[]> {
	const lists = sheet.slides.map((slide) => {
		const threads = commentThreads(pack, slide.path);
		return threads.length === 0
			? []
			: commentSheets(threads, slides.indexOf(slide) + 1, sheet.size);
	});
	return [sheet, ...(await Promise.all(lists)).flat()];
}

async function sheetsOf(pack: OfficePackage, options: PdfOptions): Promise<Sheet[]> {
	const presentation = readPresentation(pack);
	const sheets = await contentSheets(presentation, options);
	if (!options.comments) return sheets;
	const all = await Promise.all(sheets.map((sheet) => withComments(pack, presentation, sheet)));
	return all.flat();
}

/** Tells in the PDF what the presentation's file does of it. */
function writeProperties(document: PDFDocument, pack: OfficePackage): void {
	const { title, author, subject, tags } = documentProperties(pack);
	if (title !== "") document.setTitle(title, { showInWindowTitleBar: true });
	if (author !== "") document.setAuthor(author);
	if (subject !== "") document.setSubject(subject);
	if (tags !== "") document.setKeywords([tags]);
}

/** The language that the presentation gives its text, such as en-US, if any. */
function languageOf(pack: OfficePackage): string | undefined {
	const root = findPart(pack, mainPart(pack));
	return findChild(root, "p:defaultTextStyle/a:defPPr/a:defRPr")?.attributes.lang;
}

/** Writes a presentation as a PDF, its text as text in the fonts it is drawn in. */
export async function writePdf(
	start: OfficePackage,
	options: PdfOptions,
	onPage: PageProgress,
): Promise<Uint8Array> {
	const pack = options.what === "notes" ? withNotesPages(start) : start;
	const document = await PDFDocument.create({ updateMetadata: false });
	const tags = options.tags ? new PdfTags(document) : null;
	const tools = { resources: new PdfResources(document, pack), tags };
	const sheets = await sheetsOf(pack, options);
	for (const [index, { size, draw }] of sheets.entries()) {
		await onPage(index, sheets.length);
		const page = document.addPage([size.width, size.height]);
		await draw(new PdfCanvas(page, tools));
	}
	await onPage(sheets.length, sheets.length);
	tags?.write();
	if (options.properties) writeProperties(document, pack);
	const language = languageOf(pack);
	if (language !== undefined) document.setLanguage(language);
	return document.save();
}
