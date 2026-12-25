import { PDFDocument } from "pdf-lib";
import { documentProperties } from "./document-properties.ts";
import { findPart, type OfficePackage } from "./package.ts";
import { PdfCanvas } from "./pdf-canvas.ts";
import { PdfResources } from "./pdf-resources.ts";
import { PdfTags } from "./pdf-tags.ts";
import { mainPart } from "./presentation.ts";
import { layOutSheets, type SheetOptions } from "./sheets.ts";
import { findChild } from "./xml.ts";

/** How a presentation is laid out as a PDF. */
export interface PdfOptions extends SheetOptions {
	/** Whether it tells the presentation's title, author, subject and tags. */
	readonly properties: boolean;
	/** Whether it tells assistive technologies what its parts are. */
	readonly tags: boolean;
}

/** A PDF's bytes, and how many pages it has. */
export interface WrittenPdf {
	readonly bytes: Uint8Array;
	readonly pages: number;
}

/** Told after each page how many of all are drawn. Rejecting stops the PDF. */
export type PageProgress = (drawn: number, total: number) => Promise<void>;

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
): Promise<WrittenPdf> {
	const { pack, sheets, isGrey } = await layOutSheets(start, options);
	const document = await PDFDocument.create({ updateMetadata: false });
	const tags = options.tags ? new PdfTags(document) : null;
	const tools = { resources: new PdfResources(document, pack), tags, isGrey };
	for (const [index, { size, draw }] of sheets.entries()) {
		await onPage(index, sheets.length);
		const page = document.addPage([size.width, size.height]);
		const canvas = new PdfCanvas(page, tools);
		await draw(canvas);
		await canvas.finish();
	}
	await onPage(sheets.length, sheets.length);
	tags?.write();
	if (options.properties) writeProperties(document, pack);
	const language = languageOf(pack);
	if (language !== undefined) document.setLanguage(language);
	return { bytes: await document.save(), pages: sheets.length };
}
