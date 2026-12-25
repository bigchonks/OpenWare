import { PDFDocument } from "pdf-lib";
import { t } from "../text.ts";
import { coreProperty } from "./core-properties.ts";
import { currentDocument, selection } from "./document.ts";
import { loadWantedFonts } from "./fonts.ts";
import { type Layout, layOut } from "./layout.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { readPageList } from "./page-list.ts";
import { Canvas } from "./pdf-canvas.ts";
import { commentCard, drawCommentedPage } from "./pdf-comments.ts";
import { PdfFonts } from "./pdf-fonts.ts";
import { PdfImages } from "./pdf-images.ts";
import { PdfLinks } from "./pdf-links.ts";
import { drawPage } from "./pdf-page.ts";
import type { Pen } from "./pdf-pen.ts";
import type { PageSettings, PdfSettings } from "./pdf-settings.ts";
import { PdfStructure } from "./pdf-structure.ts";
import { PdfTags } from "./pdf-tags.ts";
import { selectedDocument } from "./selected-document.ts";
import type { Selection } from "./selection.ts";
import { everyChange, settleChanges, settledSelection } from "./settle-changes.ts";
import { layOutSheet } from "./sheet-layout.ts";
import { selectedPage } from "./state.ts";
import { USUAL_LANGUAGE } from "./text-look.ts";

/** How often a layout is made again for the fonts it asks for. */
const MOST_LAYOUTS = 6;

/** How long drawing goes on before the window gets to show how far it is, in milliseconds. */
const LONGEST_TURN = 40;

/** Is told how many of the pages are drawn, and may throw to stop. */
export type Progress = (done: number, count: number) => void;

/** A document with what is selected in it. */
interface Source {
	readonly document: OpenDocument;
	readonly selected: Selection;
}

type Cards = readonly ReturnType<typeof commentCard>[];

/** What is drawn: the pages of a layout, by their places from 0, and the comments beside them. */
interface Drawn {
	readonly layout: Layout;
	readonly places: readonly number[];
	readonly cards: Cards;
}

/** The document that is open, as if every change were accepted where changes do not show. */
function sourceOf(markup: boolean): Source {
	const [document, selected] = [currentDocument(), selection()];
	if (markup) return { document, selected };
	const settling = { ...everyChange(), accept: true };
	const pack = settleChanges(document, settling);
	if (pack === document.pack) return { document, selected };
	const accepted = openDocument(pack);
	return {
		document: accepted,
		selected: settledSelection(document, accepted, selected, settling),
	};
}

/** Lays a document and the cards of its comments out once all the fonts they take are loaded. */
async function settledLayout(document: OpenDocument, hasCards: boolean) {
	const lay = () => ({
		layout: layOut(document, false),
		cards: hasCards ? document.comments.map(commentCard) : [],
	});
	for (let count = 1; count < MOST_LAYOUTS; count += 1) {
		lay();
		if (!(await loadWantedFonts())) break;
	}
	return lay();
}

/** The places, from 0, of the pages in the range of the settings, or undefined where they name none. */
function placesIn(
	layout: Layout,
	{ range, pages }: PageSettings,
	selected: Selection,
): number[] | undefined {
	if (range === "current") return [selectedPage(layout, selected) - 1];
	if (range !== "pages") return [...layout.pages.keys()];
	const sections = layout.pages.map(({ section }) => section);
	return readPageList(pages, sections);
}

/** The places of the pages that the settings choose. Throws where there are none. */
function chosenPlaces(layout: Layout, settings: PageSettings, selected: Selection): number[] {
	const { parity } = settings;
	const named = placesIn(layout, settings, selected);
	if (named === undefined) {
		throw new Error(t("problem.page-list", { count: layout.pages.length }));
	}
	const left = named.filter((place) => {
		return parity === "all" || (place % 2 === 0) === (parity === "odd");
	});
	if (left.length === 0) throw new Error(t("problem.no-such-pages"));
	return left;
}

async function drawnPages(settings: PageSettings): Promise<Drawn> {
	const { document, selected } = sourceOf(settings.markup);
	const isPart = settings.range === "selection";
	const shown = isPart ? selectedDocument(document, selected) : document;
	if (shown === undefined) throw new Error(t("problem.nothing-selected"));
	const { layout, cards } = await settledLayout(shown, settings.markup);
	return { layout, cards, places: chosenPlaces(layout, settings, selected) };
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

/** The pages in groups, each of those that one sheet holds. */
function sheetsOf(places: readonly number[], perSheet: number): number[][] {
	const count = Math.ceil(places.length / perSheet);
	return Array.from({ length: count }, (_, at) => places.slice(at * perSheet, (at + 1) * perSheet));
}

type SheetPen = Omit<Pen, "canvas">;

function drawPlace(pen: Pen, place: number, cards: Cards): void {
	const page = pen.layout.pages[place];
	if (page === undefined) return;
	if (cards.length > 0) {
		drawCommentedPage(pen, place, { page, cards });
		return;
	}
	pen.links.addPage(place, pen.canvas);
	drawPage(pen, page);
}

/** Draws some pages on a new sheet. */
async function drawSheet(
	pdf: PDFDocument,
	shared: SheetPen,
	{ places, cards }: Pick<Drawn, "places" | "cards">,
	settings: PageSettings,
): Promise<void> {
	const pages = places.flatMap((place) => shared.layout.pages[place] ?? []);
	for (const page of pages) await shared.images.read(page);
	const sheet = layOutSheet(pages, settings);
	const canvas = new Canvas(pdf, sheet.width, sheet.height);
	const pen = { ...shared, canvas };
	for (const [at, { left, top, scale }] of sheet.places.entries()) {
		canvas.within([scale, 0, 0, scale, left, top], () => {
			drawPlace(pen, places[at] ?? -1, cards);
		});
	}
	canvas.finish();
}

/** Makes a PDF of the document that is open, its text kept as text. The document stays as it is. */
export async function makePdf(settings: PdfSettings, onProgress: Progress): Promise<Uint8Array> {
	const { layout, places, cards } = await drawnPages(settings);
	const { document } = layout;
	const pdf = await PDFDocument.create({ updateMetadata: false });
	const fonts = await PdfFonts.read(pdf);
	const tags = new PdfTags(pdf, settings.tags);
	const structure = new PdfStructure(document, tags.root);
	const links = new PdfLinks(pdf, layout, tags);
	const images = new PdfImages(pdf, document.pack);
	const { markup } = settings;
	const pen = { layout, fonts, images, tags, structure, links, markup };
	const turns = new Turns();
	let done = 0;
	for (const sheet of sheetsOf(places, settings.perSheet)) {
		onProgress(done, places.length);
		await turns.pass();
		await drawSheet(pdf, pen, { places: sheet, cards }, settings);
		done += sheet.length;
	}
	onProgress(done, places.length);
	links.finish();
	if (settings.bookmarks) links.addBookmarks();
	tags.finish(languageOf(document));
	if (settings.properties) writeProperties(pdf, document);
	await fonts.finish();
	return pdf.save({ updateFieldAppearances: false });
}
