import type {
	SlidesColour,
	SlidesParagraph,
	SlidesRun,
	SlidesText,
	SlidesTextFormat,
} from "@openware/tool-sdk/headless";
import { BULLET_PARTS, type DrawnBullet, readBullet } from "./bullet.ts";
import { colourInside, type DrawingContext, themeColour } from "./colour.ts";
import { listLabels } from "./list-labels.ts";
import { type DrawnLink, readLink } from "./read-link.ts";
import { symbolText } from "./symbol-text.ts";
import { readStops, type TabStops, USUAL_TAB } from "./tab-stops.ts";
import { readTextShadow, type TextShadow } from "./text-shadow.ts";
import { fontName } from "./theme.ts";
import { emuOf, pointsOf } from "./units.ts";
import {
	booleanAttribute,
	childElements,
	childrenNamed,
	element,
	findChild,
	numberAttribute,
	textInside,
	type XmlElement,
} from "./xml.ts";

/** A space between lines or paragraphs: a share of a line's height, or points. */
export interface Spacing {
	readonly unit: "lines" | "points";
	readonly value: number;
}

/** What an object gives the paragraphs of a list level that have no formatting of their own. Lengths are points. */
interface LevelLayout {
	readonly marginLeft: number;
	readonly indent: number;
	readonly bullet: DrawnBullet;
}

/** How letters are placed and shaped, besides by their font. */
interface LetterLook {
	/** How far they are raised above the line, or lowered below it where negative, in percent of their size. */
	readonly offset: number;
	/** Whether small letters are drawn as capitals, and those smaller than the others or as large. */
	readonly caps: "none" | "small" | "all";
	/** Whether all letters are to be as high as each other. */
	readonly isLevel: boolean;
	/** What is added after each character, in points. */
	readonly spacing: number;
	/** The smallest size whose letters are kerned, in points, or 0 for text that is not. */
	readonly kerning: number;
}

/** The look of letters that nothing gives any. */
export const USUAL_LETTERS: LetterLook = {
	offset: 0,
	caps: "none",
	isLevel: false,
	spacing: 0,
	kerning: 0,
};

/** The formatting that text shows, as the state tells it, with what else drawing it takes. */
export interface TextFormat extends SlidesTextFormat, LetterLook {
	/** The colour of its underline, or null for the text's own. */
	readonly underlineColour: SlidesColour | null;
	/** The colour behind it, or null for text that is not highlighted. */
	readonly highlight: SlidesColour | null;
	readonly shadow: TextShadow | null;
}

/** A run of text as the state tells it, with what else drawing it takes. */
export interface DrawnRun extends SlidesRun, TextFormat {
	readonly link: DrawnLink | null;
}

/** A paragraph as the state tells it, with what laying it out takes. Lengths are points. */
export interface DrawnParagraph extends SlidesParagraph {
	readonly runs: readonly DrawnRun[];
	/** The formatting of text typed at its end. */
	readonly end: TextFormat;
	/** Its number or bullet, or empty. */
	readonly label: string;
	readonly bullet: DrawnBullet;
	/** Its a:pPr's algn, such as ctr. */
	readonly align: string;
	readonly isRightToLeft: boolean;
	readonly marginLeft: number;
	readonly indent: number;
	readonly lineSpacing: Spacing;
	readonly spaceBefore: Spacing;
	readonly spaceAfter: Spacing;
	readonly tabs: TabStops;
	/** The run properties that its text takes its formatting from where it has none of its own, the closest first. */
	readonly defaults: readonly XmlElement[];
	/** What its object gives a list level, counting from 1. */
	levelLayout(level: number): LevelLayout;
}

/** What happens when text does not fit its object. */
export type TextFit = "none" | "shrink" | "shape";

/** An object's text as the state tells it, with what laying it out takes. */
export interface DrawnText extends SlidesText {
	readonly paragraphs: readonly DrawnParagraph[];
	/** The text margins in points. */
	readonly margins: {
		readonly left: number;
		readonly right: number;
		readonly top: number;
		readonly bottom: number;
	};
	/** Where the text sits in the object: t, ctr or b. */
	readonly anchor: string;
	/** Whether the text, as wide as its longest line, is centred across the object. */
	readonly isCentred: boolean;
	/** Its a:bodyPr's vert, such as eaVert; horz for horizontal text. */
	readonly direction: string;
	readonly wraps: boolean;
	/** How many columns its lines are in, and the space between them in points. */
	readonly columns: number;
	readonly columnSpacing: number;
	/** What happens when it does not fit its object: nothing, it shrinks, or the object follows its height. */
	readonly fit: TextFit;
	/** The a:bodyPr elements that lay it out, its own first. */
	readonly bodies: readonly XmlElement[];
	/** What shrinking the text to fit its object leaves of its size, 1 for text that is not shrunk. */
	readonly scale: number;
}

/** What gives a text the formatting it has not of its own, the closest first. */
export interface TextSources {
	readonly colours: DrawingContext;
	/** The list styles that apply to it: its object's, its placeholder's on the layout and master, and the master's. */
	readonly styles: readonly XmlElement[];
	/** The a:bodyPr elements that apply to it, its own first. */
	readonly bodies: readonly XmlElement[];
	/** The slide's position, which a slide number field shows. */
	readonly slideNumber: number;
}

/** The most columns that text is in. */
export const MOST_COLUMNS = 16;

/** What the elements of an a:bodyPr that tell how its text is fitted mean. */
const FITS: Readonly<Record<string, TextFit>> = {
	"a:noAutofit": "none",
	"a:normAutofit": "shrink",
	"a:spAutoFit": "shape",
};

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const DEFAULT_SIZE = 18;

/** The elements of a paragraph that hold its text. */
export const RUNS: ReadonlySet<string> = new Set(["a:r", "a:br", "a:fld"]);

/** The first of `sources` in which `read` finds something. */
function firstFound<Source, Found>(
	sources: readonly Source[],
	read: (source: Source) => Found | undefined,
): Found | undefined {
	for (const source of sources) {
		const found = read(source);
		if (found !== undefined) return found;
	}
	return undefined;
}

function firstAttribute(sources: readonly XmlElement[], name: string): string | undefined {
	return firstFound(sources, (source) => source.attributes[name]);
}

function firstNumber(sources: readonly XmlElement[], name: string, fallback: number): number {
	const value = Number.parseFloat(firstAttribute(sources, name) ?? "");
	return Number.isFinite(value) ? value : fallback;
}

function textColour(source: XmlElement, context: DrawingContext): SlidesColour | undefined {
	const gradient = findChild(source, "a:gradFill/a:gsLst/a:gs");
	return colourInside(findChild(source, "a:solidFill") ?? gradient, context);
}

/** Text with a link is drawn in the theme's hyperlink colour and underlined. */
function linkFormat(context: DrawingContext): Partial<SlidesTextFormat> {
	return { colour: themeColour("hlink", context), underline: "sng" };
}

/** The formatting of text that nothing gives any. */
function plainFormat(context: DrawingContext): TextFormat {
	return {
		font: context.theme.fonts.body,
		size: DEFAULT_SIZE,
		bold: false,
		italic: false,
		...USUAL_LETTERS,
		underline: "none",
		underlineColour: null,
		strike: "noStrike",
		colour: themeColour("tx1", context),
		highlight: null,
		shadow: null,
	};
}

/** The colour that run properties give the underline: null for the text's own, or undefined where they give none. */
function underlineColour(
	source: XmlElement,
	context: DrawingContext,
): SlidesColour | null | undefined {
	if (findChild(source, "a:uFillTx") !== undefined) return null;
	return colourInside(findChild(source, "a:uFill/a:solidFill"), context);
}

function readCaps(properties: readonly XmlElement[], usual: LetterLook["caps"]) {
	const caps = firstAttribute(properties, "cap");
	return caps === "none" || caps === "small" || caps === "all" ? caps : usual;
}

/** The look of letters that run properties give, the closest first, or `usual` where they give none. */
function readLetters(properties: readonly XmlElement[], usual: LetterLook): LetterLook {
	const isLevel = firstFound(properties, (each) => booleanAttribute(each, "normalizeH"));
	return {
		offset: firstNumber(properties, "baseline", usual.offset * 1000) / 1000,
		caps: readCaps(properties, usual.caps),
		isLevel: isLevel ?? usual.isLevel,
		spacing: firstNumber(properties, "spc", usual.spacing * 100) / 100,
		kerning: firstNumber(properties, "kern", usual.kerning * 100) / 100,
	};
}

/** The formatting that run properties give, the closest first, or `usual` where they give none. */
export function readFormat(
	properties: readonly XmlElement[],
	context: DrawingContext,
	usual: TextFormat = plainFormat(context),
): TextFormat {
	const typeface = firstFound(
		properties,
		(each) => findChild(each, "a:latin")?.attributes.typeface || undefined,
	);
	const isOn = (name: "b" | "i") => firstFound(properties, (each) => booleanAttribute(each, name));
	const effects = firstFound(properties, (each) => findChild(each, "a:effectLst"));
	const underlined = firstFound(properties, (each) => underlineColour(each, context));
	const links = findChild(properties[0], "a:hlinkClick") !== undefined;
	return {
		font: typeface === undefined ? usual.font : fontName(typeface, context.theme),
		size: firstNumber(properties, "sz", usual.size * 100) / 100,
		bold: isOn("b") ?? usual.bold,
		italic: isOn("i") ?? usual.italic,
		...readLetters(properties, usual),
		underline: firstAttribute(properties, "u") ?? usual.underline,
		underlineColour: underlined === undefined ? usual.underlineColour : underlined,
		strike: firstAttribute(properties, "strike") ?? usual.strike,
		colour: firstFound(properties, (each) => textColour(each, context)) ?? usual.colour,
		highlight:
			firstFound(properties, (each) => colourInside(findChild(each, "a:highlight"), context)) ??
			usual.highlight,
		shadow: effects === undefined ? usual.shadow : readTextShadow(effects, context),
		...(links ? linkFormat(context) : {}),
	};
}

/** The list style that gives every level the run properties `defaults`, an a:defRPr. */
export function styleOfEveryLevel(defaults: XmlElement): XmlElement {
	return element(
		"a:lstStyle",
		{},
		LEVELS.map((level) => element(`a:lvl${level}pPr`, {}, [defaults])),
	);
}

/** The list style that a shape style's a:fontRef amounts to: its font and colour at every level. */
export function fontReferenceStyle(reference: XmlElement): XmlElement {
	const kind = reference.attributes.idx === "major" ? "mj" : "mn";
	const colour = childElements(reference);
	const fill = colour.length === 0 ? [] : [element("a:solidFill", {}, colour)];
	const defaults = element("a:defRPr", {}, [
		...fill,
		element("a:latin", { typeface: `+${kind}-lt` }),
	]);
	return styleOfEveryLevel(defaults);
}

/** The paragraph properties that list styles give a list level. */
function levelProperties(level: number, styles: readonly XmlElement[]): XmlElement[] {
	return styles
		.flatMap((style) => [findChild(style, `a:lvl${level}pPr`), findChild(style, "a:defPPr")])
		.filter((each) => each !== undefined);
}

/** A paragraph's margin and first-line indent, in points. */
function readIndents(properties: readonly XmlElement[]) {
	return {
		marginLeft: pointsOf(firstNumber(properties, "marL", 0)),
		indent: pointsOf(firstNumber(properties, "indent", 0)),
	};
}

function readLevelLayout(level: number, { styles, colours }: TextSources): LevelLayout {
	const properties = levelProperties(level, styles);
	return { ...readIndents(properties), bullet: readBullet(undefined, properties, colours) };
}

/** The text a run, line break or field shows. */
export function readRunText(run: XmlElement, slideNumber: number): string {
	if (run.name === "a:br") return "\v";
	const isNumber = run.name === "a:fld" && run.attributes.type === "slidenum";
	return isNumber ? String(slideNumber) : textInside(findChild(run, "a:t"));
}

function readRuns(
	paragraph: XmlElement,
	defaults: readonly XmlElement[],
	{ colours, slideNumber }: TextSources,
): DrawnRun[] {
	return childElements(paragraph)
		.filter((each) => RUNS.has(each.name))
		.map((run) => {
			const own = findChild(run, "a:rPr") ?? element("a:rPr");
			return {
				text: readRunText(run, slideNumber),
				link: readLink(own),
				...readFormat([own, ...defaults], colours),
			};
		})
		.filter((run) => run.text !== "");
}

function readSpacing(properties: readonly XmlElement[], name: string, fallback: Spacing): Spacing {
	const spacing = firstFound(properties, (each) => findChild(each, name));
	const [value] = childElements(spacing);
	if (value === undefined) return fallback;
	return value.name === "a:spcPts"
		? { unit: "points", value: numberAttribute(value, "val", 0) / 100 }
		: { unit: "lines", value: numberAttribute(value, "val", 100_000) / 100_000 };
}

/** Where the tabs of a paragraph go. */
function readTabs(properties: readonly XmlElement[]): TabStops {
	return {
		stops: readStops(firstFound(properties, (each) => findChild(each, "a:tabLst"))),
		every: pointsOf(firstNumber(properties, "defTabSz", emuOf(USUAL_TAB))),
	};
}

function paragraphLevel(paragraph: XmlElement): number {
	const level = numberAttribute(findChild(paragraph, "a:pPr"), "lvl", 0) + 1;
	return Math.min(LEVELS.length, Math.max(1, Math.trunc(level)));
}

function readParagraph(paragraph: XmlElement, label: string, sources: TextSources): DrawnParagraph {
	const level = paragraphLevel(paragraph);
	const own = findChild(paragraph, "a:pPr");
	const inherited = levelProperties(level, sources.styles);
	const properties = own === undefined ? inherited : [own, ...inherited];
	const defaults = properties.flatMap((each) => childrenNamed(each, "a:defRPr"));
	const runs = readRuns(paragraph, defaults, sources);
	const lastRun = childrenNamed(paragraph, "a:r").at(-1);
	const end = findChild(lastRun, "a:rPr") ?? findChild(paragraph, "a:endParaRPr");
	const none: Spacing = { unit: "points", value: 0 };
	const bullet = readBullet(own, inherited, sources.colours);
	return {
		runs,
		level,
		end: readFormat(end === undefined ? defaults : [end, ...defaults], sources.colours),
		label: bullet.mark?.name === "a:buChar" ? symbolText(label, bullet.font) : label,
		bullet,
		align: firstAttribute(properties, "algn") ?? "l",
		isRightToLeft: firstFound(properties, (each) => booleanAttribute(each, "rtl")) ?? false,
		...readIndents(properties),
		lineSpacing: readSpacing(properties, "a:lnSpc", { unit: "lines", value: 1 }),
		spaceBefore: readSpacing(properties, "a:spcBef", none),
		spaceAfter: readSpacing(properties, "a:spcAft", none),
		tabs: readTabs(properties),
		defaults,
		levelLayout: (other) => readLevelLayout(other, sources),
	};
}

function bulletOf(paragraph: XmlElement, styles: readonly XmlElement[]): XmlElement | undefined {
	const own = childrenNamed(paragraph, "a:pPr");
	const properties = [...own, ...levelProperties(paragraphLevel(paragraph), styles)];
	return firstFound(properties, (each) =>
		childElements(each).find((child) => BULLET_PARTS.mark.includes(child.name)),
	);
}

/** The paragraphs of a p:txBody; one empty paragraph for an object that has none yet. */
function paragraphsIn(body: XmlElement | undefined): XmlElement[] {
	const paragraphs = childrenNamed(body, "a:p");
	return paragraphs.length === 0 ? [element("a:p")] : paragraphs;
}

/** How many columns text is in and how it is fitted to its object. */
function readFlow(bodies: readonly XmlElement[]) {
	const fit = firstFound(bodies, (each) => childElements(each).find(({ name }) => name in FITS));
	const columns = Math.trunc(firstNumber(bodies, "numCol", 1));
	const isShrunk = fit?.name === "a:normAutofit";
	return {
		columns: Math.min(MOST_COLUMNS, Math.max(1, columns)),
		columnSpacing: Math.max(0, pointsOf(firstNumber(bodies, "spcCol", 0))),
		fit: FITS[fit?.name ?? ""] ?? "none",
		scale: isShrunk ? numberAttribute(fit, "fontScale", 100_000) / 100_000 : 1,
	};
}

/** Reads an object's text, its formatting taken from its sources where it has none of its own. */
export function readText(body: XmlElement | undefined, sources: TextSources): DrawnText {
	const { styles, bodies } = sources;
	const paragraphs = paragraphsIn(body);
	const labels = listLabels(
		paragraphs.map((each) => ({ level: paragraphLevel(each), bullet: bulletOf(each, styles) })),
	);
	const margin = (name: string, usual: number) => pointsOf(firstNumber(bodies, name, usual));
	return {
		bodies,
		paragraphs: paragraphs.map((each, index) => readParagraph(each, labels[index] ?? "", sources)),
		margins: {
			left: margin("lIns", 91_440),
			right: margin("rIns", 91_440),
			top: margin("tIns", 45_720),
			bottom: margin("bIns", 45_720),
		},
		anchor: firstAttribute(bodies, "anchor") ?? "t",
		isCentred: firstFound(bodies, (each) => booleanAttribute(each, "anchorCtr")) ?? false,
		direction: firstAttribute(bodies, "vert") ?? "horz",
		wraps: firstAttribute(bodies, "wrap") !== "none",
		...readFlow(bodies),
	};
}

/** A text's characters, its paragraphs joined by "\n", as the text commands count offsets. */
export function plainText(text: SlidesText | null): string {
	return (text?.paragraphs ?? [])
		.map((paragraph) => paragraph.runs.map((run) => run.text).join(""))
		.join("\n");
}
