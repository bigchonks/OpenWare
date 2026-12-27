import { t } from "../text.ts";
import { choice, numberWithin, optionalFlag } from "./arguments.ts";
import { AUTOMATIC, LINE_STYLES, type LineStyle, lineStyleOf, sideLine } from "./box-elements.ts";
import {
	BOX_SETTINGS,
	type BoxSetting,
	boxSettings,
	drawnSides,
	givenColour,
	givenSides,
	givenSpaces,
	givenWidth,
	LINE_EFFECTS,
	widthArgument,
} from "./box-settings.ts";
import type { Arguments } from "./command.ts";
import { ARTS, type Art, artValue } from "./page-art.ts";
import {
	type BorderedPages,
	type BorderFit,
	MOST_ART_WIDTH,
	PAGE_SIDES,
	type PageBorder,
	type PageBorders,
	type PageSide,
	pageBordersAttributes,
	readPageBorders,
} from "./page-borders.ts";
import { USUAL_FROM_EDGE } from "./placed-page-border.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { type FromText, USUAL_FROM_TEXT } from "./text-spaces.ts";
import type { Theme } from "./theme.ts";
import { element, type XmlElement } from "./xml.ts";

/** The name that the Art list has for a border that is a line. */
export const NO_ART = "(none)";

export const ART_CHOICES = [NO_ART, ...ARTS] as const;

export const WHOLE_DOCUMENT = "Whole document";

/** The pages that each choice of Apply to draws the border on. */
const APPLIED_PAGES = {
	[WHOLE_DOCUMENT]: "all",
	"This section": "all",
	"This section - First page only": "first",
	"This section - All except first page": "others",
} as const satisfies Readonly<Record<string, BorderedPages>>;

export type AppliedTo = keyof typeof APPLIED_PAGES;

export const APPLIED_TO = Object.keys(APPLIED_PAGES) as readonly AppliedTo[];

export const FROM_EDGE = "Edge of page";
export const MEASURES = [FROM_EDGE, "Text"] as const;

export type Measure = (typeof MEASURES)[number];

/** The width in points of a new line and of an art that is chosen. */
export const USUAL_LINE_WIDTH = 0.5;
export const USUAL_ART_WIDTH = 12;

/** What the Page Border tab and its options set, by the names that the command takes. */
export interface PageBorderSettings {
	readonly setting: BoxSetting;
	/** Its line, or null for one that the dialog does not list. */
	readonly style: LineStyle | null;
	readonly colour: string;
	/** Points. */
	readonly width: number;
	readonly art: Art | typeof NO_ART;
	readonly sides: readonly PageSide[];
	readonly applyTo: AppliedTo;
	readonly measureFrom: Measure;
	/** The space from the page's edge or the text, in points. */
	readonly margins: FromText;
	readonly surroundHeader: boolean;
	readonly surroundFooter: boolean;
	readonly alwaysInFront: boolean;
	readonly alignEdges: boolean;
}

/** The space that a border has from what it is measured from where nothing says another. */
export function usualMargins(measure: Measure): FromText {
	if (measure === "Text") return USUAL_FROM_TEXT;
	const space = USUAL_FROM_EDGE;
	return { top: space, bottom: space, left: space, right: space };
}

// What there is

/** The settings of the border that a section has, or of one without any. */
export function openedPageBorder(borders: PageBorders | null, fit: BorderFit): PageBorderSettings {
	const { sides = {}, pages = "all", isFromEdge = true, isInFront = true } = borders ?? {};
	const lines = PAGE_SIDES.map((side) => [side, sides[side] ?? null] as const);
	const [first] = lines.flatMap(([, line]) => line ?? []);
	const look = boxSettings({ sides: new Map(lines), shading: null });
	const measureFrom = isFromEdge ? FROM_EDGE : "Text";
	const spaces = lines.flatMap(([side, line]) => (line === null ? [] : [[side, line.space]]));
	return {
		...{ setting: look.setting, colour: look.colour, width: look.width },
		style: first?.art ? "Single solid line" : lineStyleOf(first?.style ?? "single"),
		art: first?.art ?? NO_ART,
		sides: lines.flatMap(([side, line]) => (line === null ? [] : [side])),
		// A border on every page is offered to every section, as a new one is.
		applyTo: APPLIED_TO.find((each) => APPLIED_PAGES[each] === pages) ?? WHOLE_DOCUMENT,
		measureFrom,
		margins: { ...usualMargins(measureFrom), ...Object.fromEntries(spaces) },
		surroundHeader: fit.surroundsHeader,
		surroundFooter: fit.surroundsFooter,
		alwaysInFront: isInFront,
		alignEdges: fit.alignsEdges,
	};
}

// What is given

/** The width of an art that arguments give, in whole points. */
function givenArtWidth(args: Arguments): number | undefined {
	const field = t("borders.width");
	const message = t("problem.field-points", { field, least: 1, most: MOST_ART_WIDTH });
	const width = numberWithin(widthArgument(args), [1, MOST_ART_WIDTH], message);
	return width === undefined ? undefined : Math.round(width);
}

/** The art and the width of a border. An art that is chosen has the usual width, and so has the line that takes its place. */
function givenArt(
	args: Arguments,
	opened: PageBorderSettings,
): Pick<PageBorderSettings, "art" | "width"> {
	const usual = args.style === undefined ? opened.art : NO_ART;
	const art = choice(args, "art", { choices: ART_CHOICES, usual });
	const usualWidth = art === NO_ART ? USUAL_LINE_WIDTH : USUAL_ART_WIDTH;
	const width = art === NO_ART ? givenWidth(args) : givenArtWidth(args);
	return { art, width: width ?? (art === opened.art ? opened.width : usualWidth) };
}

/** What the border is measured from, and its space from that. */
function givenPlace(
	args: Arguments,
	opened: PageBorderSettings,
): Pick<PageBorderSettings, "measureFrom" | "margins"> {
	const usual = opened.measureFrom;
	const measureFrom = choice(args, "measureFrom", { choices: MEASURES, usual });
	const usualSpaces = usualMargins(measureFrom);
	const kept = measureFrom === opened.measureFrom ? opened.margins : usualSpaces;
	return { measureFrom, margins: givenSpaces(args, "margins", usualSpaces) ?? kept };
}

/** The settings that arguments give, those of the section where they leave one out. Throws a problem for one that there is not. */
export function pageBorderSettings(
	args: Arguments,
	opened: PageBorderSettings,
	theme: Theme,
): PageBorderSettings {
	const sides = givenSides(args, PAGE_SIDES);
	const usual = sides === undefined ? opened.setting : "Custom";
	return {
		setting: choice(args, "setting", { choices: BOX_SETTINGS, usual }),
		style: choice(args, "style", { choices: LINE_STYLES, usual: undefined }) ?? opened.style,
		colour: givenColour(args, "colour", AUTOMATIC, theme) ?? opened.colour,
		...givenArt(args, opened),
		sides: sides ?? opened.sides,
		applyTo: choice(args, "applyTo", { choices: APPLIED_TO, usual: opened.applyTo }),
		...givenPlace(args, opened),
		surroundHeader: optionalFlag(args, "surroundHeader") ?? opened.surroundHeader,
		surroundFooter: optionalFlag(args, "surroundFooter") ?? opened.surroundFooter,
		alwaysInFront: optionalFlag(args, "alwaysInFront") ?? opened.alwaysInFront,
		alignEdges: optionalFlag(args, "alignEdges") ?? opened.alignEdges,
	};
}

// What it changes

/** The sides that settings draw. */
export function drawnPageSides({ setting, sides }: PageBorderSettings): readonly PageSide[] {
	return drawnSides(setting, sides);
}

/** The elements of the sides that settings draw, in the order the schema has them. */
function sideElements(settings: PageBorderSettings, theme: Theme): XmlElement[] {
	const { setting, style, width, colour, art, margins } = settings;
	const effect = LINE_EFFECTS[setting];
	const line = sideLine({ style: style ?? "Single solid line", width, colour, effect }, theme);
	const drawn = drawnPageSides(settings);
	const own = art === NO_ART ? {} : { "w:val": artValue(art), "w:sz": width };
	return (["top", "left", "bottom", "right"] as const)
		.filter((side) => drawn.includes(side))
		.map((side) => element(`w:${side}`, { ...line, ...own, "w:space": Math.round(margins[side]) }));
}

/** The setup of a section, a w:sectPr, with the page border that settings draw in place of its own. */
export function withPageBorders(
	setup: XmlElement,
	settings: PageBorderSettings,
	theme: Theme,
): XmlElement {
	const sides = sideElements(settings, theme);
	if (sides.length === 0) return withoutProperties(setup, "w:pgBorders");
	const attributes = pageBordersAttributes({
		pages: APPLIED_PAGES[settings.applyTo],
		isFromEdge: settings.measureFrom === FROM_EDGE,
		isInFront: settings.alwaysInFront,
	});
	return withProperty(setup, element("w:pgBorders", attributes, sides));
}

/** The sides that settings draw, to show before they are applied. */
export function previewedSides(
	settings: PageBorderSettings,
	theme: Theme,
): Readonly<Partial<Record<PageSide, PageBorder>>> {
	const setup = withPageBorders(element("w:sectPr"), settings, theme);
	return readPageBorders(setup, theme)?.sides ?? {};
}
