import { PDFDocument } from "pdf-lib";
import {
	type ChosenLayout,
	chosenSheets,
	drawOnSheet,
	layOutChosen,
	sheetFor,
} from "./chosen-pages.ts";
import { coreProperty } from "./core-properties.ts";
import type { OpenDocument } from "./open-document.ts";
import { Canvas } from "./pdf-canvas.ts";
import { PdfFonts } from "./pdf-fonts.ts";
import { PdfImages } from "./pdf-images.ts";
import { PdfLinks } from "./pdf-links.ts";
import type { Pen } from "./pdf-pen.ts";
import type { PdfSettings } from "./pdf-settings.ts";
import { PdfStructure } from "./pdf-structure.ts";
import { PdfTags } from "./pdf-tags.ts";
import { drawText } from "./pdf-text.ts";
import { USUAL_LANGUAGE } from "./text-look.ts";

/** How long drawing goes on before the window gets to show how far it is, in milliseconds. */
const LONGEST_TURN = 40;

/** Is told how many of the pages are drawn, and may throw to stop. */
type Progress = (done: number, count: number) => void;

/** A PDF that was made. */
export interface MadePdf {
	readonly bytes: Uint8Array;
	/** The number of its sheets, each a page of the PDF. */
	readonly sheets: number;
}

function writeProperties(pdf: PDFDocument, { pack }: OpenDocument): void {
	const [title, author] = [coreProperty(pack, "dc:title"), coreProperty(pack, "dc:creator")];
	const [subject, tags] = [coreProperty(pack, "dc:subject"), coreProperty(pack, "cp:keywords")];
	if (title !== "") pdf.setTitle(title, { showInWindowTitleBar: true });
	if (author !== "") pdf.setAuthor(author);
	if (subject !== "") pdf.setSubject(subject);
	if (tags !== "") pdf.setKeywords([tags]);
}

/** The language of a document's text, as its first paragraph has it. */
function languageOf({ looks, body }: OpenDocument): string {
	const [first] = body.paragraphs;
	return (first && looks.paragraph(first).mark.proofing) ?? USUAL_LANGUAGE;
}

/** Lets the window show how far a long drawing is, and take the click that stops it. */
class Turns {
	private started = performance.now();

	async pass(): Promise<void> {
		if (performance.now() - this.started < LONGEST_TURN) return;
		await new Promise((resolve) => {
			setTimeout(resolve);
		});
		this.started = performance.now();
	}
}

/** What all the sheets of a PDF are drawn with. */
interface Tools extends Pick<Pen, "layout" | "structure" | "markup" | "parts"> {
	readonly fonts: PdfFonts;
	readonly images: PdfImages;
	readonly tags: PdfTags;
	readonly links: PdfLinks;
}

/** A pen that draws on one sheet of a PDF. */
function penOn(canvas: Canvas, { fonts, images, tags, links, ...shared }: Tools): Pen {
	return {
		...shared,
		canvas,
		mark: (tag, draw) => tags.mark(canvas, tag, draw),
		write: (text) => drawText(canvas, fonts, text),
		pictureAt: (path, look) => {
			const image = images.at({ path, look });
			return image && ((area) => canvas.image(image, area));
		},
		link: (area, target, tag) => links.add(canvas, area, target, tag),
		startPage: (place) => links.addPage(place, canvas),
	};
}

/** A sheet with the places of its pages, from 0, and the comments beside them. */
interface DrawnSheet extends Pick<ChosenLayout, "cards"> {
	readonly places: readonly number[];
	readonly sheet: ReturnType<typeof sheetFor>;
}

/** Draws some pages on a new sheet. */
async function drawSheet(
	pdf: PDFDocument,
	tools: Tools,
	{ places, cards, sheet }: DrawnSheet,
): Promise<void> {
	const pages = places.flatMap((place) => tools.layout.pages[place] ?? []);
	for (const page of pages) await tools.images.read(page);
	const canvas = new Canvas(pdf, sheet.width, sheet.height);
	drawOnSheet(penOn(canvas, tools), places, sheet, cards);
	canvas.finish();
}

/** Makes a PDF of the document that is open, its text kept as text. The document stays as it is. */
export async function makePdf(settings: PdfSettings, onProgress: Progress): Promise<MadePdf> {
	const chosen = await layOutChosen(settings);
	const sheets = chosenSheets(chosen, settings);
	const { layout, cards, parts } = chosen;
	const { document } = layout;
	const pdf = await PDFDocument.create({ updateMetadata: false });
	const fonts = await PdfFonts.read(pdf);
	const tags = new PdfTags(pdf, settings.tags);
	const structure = new PdfStructure(document, tags.root);
	const links = new PdfLinks(pdf, layout, tags);
	const images = new PdfImages(pdf, document.pack);
	const { markup } = settings;
	const tools = { layout, fonts, images, tags, structure, links, markup, parts };
	const turns = new Turns();
	const count = sheets.flat().length;
	let done = 0;
	for (const places of sheets) {
		onProgress(done, count);
		await turns.pass();
		const sheet = sheetFor(chosen, places, settings);
		await drawSheet(pdf, tools, { places, cards, sheet });
		done += places.length;
	}
	onProgress(done, count);
	links.finish();
	if (settings.bookmarks) links.addBookmarks();
	tags.finish(languageOf(document));
	if (settings.properties) writeProperties(pdf, document);
	await fonts.finish();
	const bytes = await pdf.save({ updateFieldAppearances: false });
	return { bytes, sheets: sheets.length };
}
