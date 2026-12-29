import { t } from "../text.ts";
import { bookletSheets } from "./booklet-sheets.ts";
import { currentDocument, selection } from "./document.ts";
import { loadWantedFonts } from "./fonts.ts";
import { type Layout, layOut } from "./layout.ts";
import { sharesSheet } from "./multiple-pages.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { option } from "./options.ts";
import { readPageFill } from "./page-fill.ts";
import { readPageList } from "./page-list.ts";
import { type CommentCard, commentCard, drawCommentedPage } from "./pdf-comments.ts";
import { drawPage } from "./pdf-page.ts";
import type { DrawnParts, Pen } from "./pdf-pen.ts";
import type { PageSettings } from "./pdf-settings.ts";
import { selectedDocument } from "./selected-document.ts";
import { cursorAt, type Selection } from "./selection.ts";
import { everyChange, settleChanges, settledSelection } from "./settle-changes.ts";
import { layOutPair, layOutSheet } from "./sheet-layout.ts";
import { type MarkRoom, NO_MARKS } from "./shown-marks.ts";
import { selectedPage } from "./state.ts";
import { withFieldsUpdated } from "./updated-fields.ts";

/** How often a layout is made again for the fonts it asks for. */
const MOST_LAYOUTS = 6;

/** A document with what is selected in it. */
interface Source {
	readonly document: OpenDocument;
	readonly selected: Selection;
}

/** What sheets are drawn from: the document or the part of it that is selected on its pages, and the comments beside them. */
export interface ChosenLayout {
	readonly layout: Layout;
	readonly cards: readonly CommentCard[];
	readonly selected: Selection;
	readonly parts: DrawnParts;
}

const EVERY_PART: DrawnParts = { drawings: true, highlight: true, background: null };

/** What the options have the sheets of a document show. */
function chosenParts(document: OpenDocument): DrawnParts {
	const fill = option("exportBackground") ? readPageFill(document) : null;
	return {
		drawings: option("exportDrawings"),
		highlight: option("showHighlight"),
		background: fill?.kind === "solid" ? fill.colour.hex : null,
	};
}

/** The document that is open, its fields updated where the options say so, and as if every change were accepted where changes do not show. */
function sourceOf(markup: boolean): Source {
	const written = { document: currentDocument(), selected: selection() };
	const { document, selected } = option("exportUpdateFields")
		? withFieldsUpdated(written.document, written.selected)
		: written;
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
async function settledLayout(document: OpenDocument, marks: MarkRoom, hasCards: boolean) {
	const lay = () => ({
		layout: layOut(document, marks),
		cards: hasCards ? document.comments.map(commentCard) : [],
	});
	for (let count = 1; count < MOST_LAYOUTS; count += 1) {
		lay();
		if (!(await loadWantedFonts())) break;
	}
	return lay();
}

/** Lays out what the settings take sheets from. Throws for a selection where nothing is selected. */
export async function layOutChosen({
	range,
	markup,
}: Pick<PageSettings, "range" | "markup">): Promise<ChosenLayout> {
	const { document, selected } = sourceOf(markup);
	const shown = range === "selection" ? selectedDocument(document, selected) : document;
	if (shown === undefined) throw new Error(t("problem.nothing-selected"));
	const marks = { ...NO_MARKS, hidden: option("exportHiddenText") };
	const laidOut = await settledLayout(shown, marks, markup);
	return { ...laidOut, selected, parts: chosenParts(document) };
}

/** Lays out a document that need not be the one that is open, nothing of it selected. */
export async function layOutWhole(document: OpenDocument): Promise<ChosenLayout> {
	const start = cursorAt({ in: null, paragraph: 1, offset: 0 });
	const laidOut = await settledLayout(document, NO_MARKS, false);
	return { ...laidOut, selected: start, parts: EVERY_PART };
}

/** The places, from 0, of the pages in the range of the settings, or undefined where they name none. */
function placesIn(
	{ layout, selected }: ChosenLayout,
	{ range, pages }: PageSettings,
): number[] | undefined {
	if (range === "current") return [selectedPage(layout, selected) - 1];
	if (range !== "pages") return [...layout.pages.keys()];
	const sections = layout.pages.map(({ section }) => section);
	return readPageList(pages, sections);
}

/** The places of the pages that the settings choose. Throws where there are none. */
function chosenPlaces(chosen: ChosenLayout, settings: PageSettings): number[] {
	const { parity } = settings;
	const named = placesIn(chosen, settings);
	if (named === undefined) {
		throw new Error(t("problem.page-list", { count: chosen.layout.pages.length }));
	}
	const left = named.filter((place) => {
		return parity === "all" || (place % 2 === 0) === (parity === "odd");
	});
	if (left.length === 0) throw new Error(t("problem.no-such-pages"));
	return left;
}

/** The place that stands for the blank half of a sheet, which no page has. */
const NO_PAGE = -1;

/** Whether each sheet holds the two pages that it is cut into, which more pages on one sheet take the place of. */
function holdsPairs({ layout }: ChosenLayout, { perSheet }: PageSettings): boolean {
	return perSheet === 1 && sharesSheet(layout.document.multiplePages);
}

/** The places of the pages that the settings choose, in groups that one sheet holds each. Throws where there are none. */
export function chosenSheets(chosen: ChosenLayout, settings: PageSettings): number[][] {
	const places = chosenPlaces(chosen, settings);
	const hasPairs = holdsPairs(chosen, settings);
	if (hasPairs && chosen.layout.document.multiplePages === "Book fold") {
		return bookletSheets(places).map((side) => side.map((place) => place ?? NO_PAGE));
	}
	const perSheet = hasPairs ? 2 : settings.perSheet;
	const count = Math.ceil(places.length / perSheet);
	return Array.from({ length: count }, (_, at) => places.slice(at * perSheet, (at + 1) * perSheet));
}

/** Lays out the sheet that holds some pages, by their places from 0. A blank half is as large as the page beside it. */
export function sheetFor(
	chosen: ChosenLayout,
	places: readonly number[],
	settings: PageSettings,
): ReturnType<typeof layOutSheet> {
	const { pages, document } = chosen.layout;
	const first = places.map((place) => pages[place]).find((page) => page !== undefined);
	const held = places.flatMap((place) => pages[place] ?? first ?? []);
	if (!holdsPairs(chosen, settings)) return layOutSheet(held, settings);
	const setup = document.sections[(first?.section ?? 1) - 1];
	return layOutPair(held, settings.paper, setup?.orientation === "landscape");
}

function drawPlace(pen: Pen, place: number, cards: ChosenLayout["cards"]): void {
	const page = pen.layout.pages[place];
	if (page === undefined) return;
	if (cards.length > 0) {
		drawCommentedPage(pen, place, { page, cards });
		return;
	}
	pen.startPage(place);
	drawPage(pen, page);
}

/** Draws the pages of a sheet, by their places from 0, where its layout has them. */
export function drawOnSheet(
	pen: Pen,
	pages: readonly number[],
	sheet: ReturnType<typeof layOutSheet>,
	cards: ChosenLayout["cards"],
): void {
	for (const [at, { left, top, scale }] of sheet.places.entries()) {
		pen.canvas.within([scale, 0, 0, scale, left, top], () => {
			drawPlace(pen, pages[at] ?? -1, cards);
		});
	}
}
