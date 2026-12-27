import { t } from "../text.ts";
import { choice, numberWithin, optionalFlag } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { changeSections, withStart } from "./edit-sections.ts";
import {
	facesPages,
	MULTIPLE_PAGES,
	type MultiplePages,
	pageOn,
	sheetOf,
	withMultiplePages,
} from "./multiple-pages.ts";
import type { OpenDocument, OpenSection } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { withMarginAttributes, withPaper } from "./page-setup.ts";
import { PAGE_PAPERS, type PagePaper, paperFor, paperNamed } from "./papers.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import {
	VERTICAL_ALIGNMENTS,
	type VerticalAlignment,
	verticalAlignmentElement,
} from "./sections.ts";
import { switchSetting } from "./settings.ts";
import { turnedMargins } from "./turned-margins.ts";
import { element, type XmlElement } from "./xml.ts";

export const ORIENTATIONS = ["Portrait", "Landscape"] as const;
export const GUTTER_POSITIONS = ["Left", "Top"] as const;
export const PAPER_SIZES = [...PAGE_PAPERS, "Custom size"] as const;

/** What w:type calls each way that a section starts. */
const WRITTEN_STARTS = {
	Continuous: "continuous",
	"New column": "nextColumn",
	"New page": "nextPage",
	"Even page": "evenPage",
	"Odd page": "oddPage",
} as const;

export type SectionStart = keyof typeof WRITTEN_STARTS;

export const SECTION_STARTS: readonly SectionStart[] = [
	...(["Continuous", "New column", "New page"] as const),
	...(["Even page", "Odd page"] as const),
];

/** The settings that are lengths in points, by the names the command takes. */
const LENGTHS = [
	...(["top", "bottom", "left", "right", "gutter"] as const),
	...(["width", "height", "header", "footer"] as const),
] as const;

export type PageLength = (typeof LENGTHS)[number];

/** How a section's pages are set up, as Page Setup shows it: its paper is the sheet, which may hold two pages. */
export interface PageLook extends Readonly<Record<PageLength, number>> {
	readonly gutterPosition: (typeof GUTTER_POSITIONS)[number];
	readonly orientation: (typeof ORIENTATIONS)[number];
	readonly multiplePages: MultiplePages;
	readonly paperSize: PagePaper | "Custom size";
	readonly sectionStart: SectionStart;
	readonly suppressEndnotes: boolean;
	readonly oddEven: boolean;
	readonly firstPage: boolean;
	readonly verticalAlignment: VerticalAlignment;
}

/** The least of a page's width and height that its margins leave for text, in points. */
const LEAST_TEXT = 36;

/** How far below that they may go from rounding alone. */
const ROUNDING = 0.01;

/** The least and the most points that a length may have. */
export function lengthRange(name: PageLength): readonly [number, number] {
	return [name === "width" || name === "height" ? 72 : 0, 1584];
}

/** What w:type calls the way that a section starts. */
export function writtenStart(start: SectionStart): string {
	return WRITTEN_STARTS[start];
}

/** How the pages of a section of a document are set up. */
export function openedLook(document: OpenDocument, section: OpenSection): PageLook {
	const { multiplePages, isGutterAtTop, evenDiffers } = document;
	const { margins, gutter, distance, verticalAlignment } = section;
	const isLandscape = section.orientation === "landscape";
	const sheet = sheetOf(section, { isLandscape, multiplePages });
	return {
		...{ ...margins, gutter, ...sheet, ...distance, multiplePages, verticalAlignment },
		gutterPosition: isGutterAtTop ? "Top" : "Left",
		orientation: isLandscape ? "Landscape" : "Portrait",
		paperSize: paperNamed(sheet, isLandscape) ?? "Custom size",
		sectionStart:
			SECTION_STARTS.find((each) => WRITTEN_STARTS[each] === section.start) ?? "New page",
		suppressEndnotes: section.suppressesEndnotes,
		oddEven: evenDiffers,
		firstPage: section.firstDiffers,
	};
}

function lengthArguments(args: Arguments): Partial<Record<PageLength, number>> {
	const given = LENGTHS.flatMap((name) => {
		const [least, most] = lengthRange(name);
		const message = t("problem.field-points", { field: t(`page-setup.${name}`), least, most });
		const length = numberWithin(args[name], [least, most], message);
		return length === undefined ? [] : [[name, length] as const];
	});
	return Object.fromEntries(given);
}

/** The settings that arguments give, without those they leave out. Throws for any that is none. */
export function givenLook(args: Arguments): Partial<PageLook> {
	const read = <Choice extends string>(name: string, choices: readonly Choice[]) =>
		choice(args, name, { choices, usual: undefined });
	const given = {
		gutterPosition: read("gutterPosition", GUTTER_POSITIONS),
		orientation: read("orientation", ORIENTATIONS),
		multiplePages: read("multiplePages", MULTIPLE_PAGES),
		paperSize: read("paperSize", PAPER_SIZES),
		sectionStart: read("sectionStart", SECTION_STARTS),
		verticalAlignment: read("verticalAlignment", VERTICAL_ALIGNMENTS),
		suppressEndnotes: optionalFlag(args, "suppressEndnotes"),
		oddEven: optionalFlag(args, "oddEven"),
		firstPage: optionalFlag(args, "firstPage"),
	};
	const known = Object.entries(given).filter(([, value]) => value !== undefined);
	return { ...lengthArguments(args), ...Object.fromEntries(known) };
}

/** Pages turned to stand or lie, with their paper and margins. A book fold lies. */
function turnedLook(look: PageLook, given: Partial<PageLook>): PageLook {
	const wanted = given.orientation ?? look.orientation;
	const orientation = given.multiplePages === "Book fold" ? "Landscape" : wanted;
	if (orientation === look.orientation) return look;
	const { width, height } = look;
	const margins = turnedMargins(look, orientation === "Landscape" ? "landscape" : "portrait");
	return { ...look, ...margins, orientation, width: height, height: width };
}

/** A look once some of its settings are chosen or typed, with all that follows from them. */
export function changedLook(look: PageLook, given: Partial<PageLook>): PageLook {
	const turned = turnedLook(look, given);
	const { orientation } = turned;
	const isLandscape = orientation === "Landscape";
	const { paperSize = "Custom size" } = given;
	const paper = paperSize === "Custom size" ? {} : paperFor(paperSize, isLandscape);
	const changed = { ...turned, ...paper, ...given, orientation };
	const isCustom = given.paperSize === "Custom size";
	return {
		...changed,
		gutterPosition: facesPages(changed.multiplePages) ? "Left" : changed.gutterPosition,
		paperSize: (isCustom ? undefined : paperNamed(changed, isLandscape)) ?? "Custom size",
	};
}

/** The settings of a look that hold for the whole document. */
function documentWide({ multiplePages, gutterPosition, oddEven }: Partial<PageLook>) {
	return {
		...(multiplePages === undefined ? {} : { multiplePages }),
		...(gutterPosition === undefined ? {} : { gutterPosition }),
		...(oddEven === undefined ? {} : { oddEven }),
	};
}

/** The page that a look puts on its sheet. */
function pageOf(look: PageLook) {
	return pageOn(look, {
		isLandscape: look.orientation === "Landscape",
		multiplePages: look.multiplePages,
	});
}

/** Throws where margins leave a page too little room for text. */
function checkRoom(look: PageLook): void {
	const { width, height } = pageOf(look);
	const { top, bottom, left, right, gutter, gutterPosition } = look;
	const [above, beside] = gutterPosition === "Top" ? [gutter, 0] : [0, gutter];
	const least = LEAST_TEXT - ROUNDING;
	if (width - left - right - beside < least) throw new Error(t("problem.wide-margins"));
	if (height - top - bottom - above < least) throw new Error(t("problem.high-margins"));
}

function switched(setup: XmlElement, name: string, on: boolean): XmlElement {
	return on ? withProperty(setup, element(name)) : withoutProperties(setup, name);
}

function withPage(setup: XmlElement, before: PageLook, after: PageLook): XmlElement {
	const [old, page] = [pageOf(before), pageOf(after)];
	const isSame =
		old.width === page.width &&
		old.height === page.height &&
		before.orientation === after.orientation;
	if (isSame) return setup;
	const orientation = after.orientation === "Landscape" ? "landscape" : "portrait";
	return withPaper(setup, { ...page, orientation });
}

function withVerticalAlignment(setup: XmlElement, { verticalAlignment }: PageLook): XmlElement {
	return verticalAlignment === "Top"
		? withoutProperties(setup, "w:vAlign")
		: withProperty(setup, verticalAlignmentElement(verticalAlignment));
}

/** A section's setup, a w:sectPr, with what differs between two looks. */
function withLook(setup: XmlElement, before: PageLook, after: PageLook): XmlElement {
	const differs = (name: keyof PageLook) => before[name] !== after[name];
	let changed = withMarginAttributes(withPage(setup, before, after), before, after);
	if (differs("sectionStart")) changed = withStart(changed, writtenStart(after.sectionStart));
	if (differs("verticalAlignment")) changed = withVerticalAlignment(changed, after);
	if (differs("suppressEndnotes")) {
		changed = switched(changed, "w:noEndnote", after.suppressEndnotes);
	}
	return differs("firstPage") ? switched(changed, "w:titlePg", after.firstPage) : changed;
}

/** The package with the settings that hold for all of a document. */
function withDocumentLook(
	pack: OfficePackage,
	{ main }: OpenDocument,
	{ multiplePages, gutterPosition, oddEven }: PageLook,
): OfficePackage {
	const joined = withMultiplePages(pack, main, multiplePages);
	const bound = switchSetting(joined, main, {
		name: "w:gutterAtTop",
		on: gutterPosition === "Top",
	});
	return switchSetting(bound, main, { name: "w:evenAndOddHeaders", on: oddEven });
}

/** Whether two looks differ in any setting. */
function isChanged(before: PageLook, after: PageLook): boolean {
	return Object.entries(after).some(([name, value]) => before[name as keyof PageLook] !== value);
}

/** The package of a document with settings for some of its sections, those for the whole document in all of them. Throws where margins leave no room for text. */
export function withPageLook(
	document: OpenDocument,
	sections: readonly OpenSection[],
	given: Partial<PageLook>,
): OfficePackage {
	const everywhere = documentWide(given);
	const looksOf = (section: OpenSection) => {
		const before = openedLook(document, section);
		const own = sections.includes(section) ? given : everywhere;
		return { before, after: changedLook(before, own) };
	};
	const looks = document.sections.map((section) => ({ section, ...looksOf(section) }));
	const changed = looks.filter(({ before, after }) => isChanged(before, after));
	const [first] = changed;
	if (first === undefined) return document.pack;
	for (const { after } of changed) checkRoom(after);
	const setups = new Map(changed.map((look) => [look.section.last, look]));
	const pack = changeSections(
		document,
		changed.map(({ section }) => section),
		(setup, { last }) => {
			const { before, after } = setups.get(last) ?? first;
			return withLook(setup, before, after);
		},
	);
	return withDocumentLook(pack, document, first.after);
}
