import { createSignal } from "solid-js";
import { choice, optionalFlag } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { documentVariable, withDocumentVariable } from "./document-variables.ts";
import type { OfficePackage } from "./package.ts";
import { settingsOf, withSetting } from "./settings.ts";
import { booleanAttribute, element, findChild, type XmlElement } from "./xml.ts";

/** Which styles lists show. */
export const STYLES_SHOWN = [
	...(["Recommended", "In use"] as const),
	...(["In current document", "All styles"] as const),
] as const;

/** The orders that lists of styles have. */
export const STYLE_ORDERS = [
	...(["Alphabetical", "As Recommended"] as const),
	...(["Font", "Based on", "By type"] as const),
] as const;

type StylesShown = (typeof STYLES_SHOWN)[number];
export type StyleOrder = (typeof STYLE_ORDERS)[number];

/** The kinds of formatting set beside styles that the Styles pane can list among them. */
export const LISTED_FORMATTING = [
	"paragraphFormatting",
	"fontFormatting",
	"bulletFormatting",
] as const;

const SWITCHES = [
	...LISTED_FORMATTING,
	...(["showNextHeading", "hideBuiltInName"] as const),
	...(["showPreview", "disableLinked"] as const),
] as const;

type Switch = (typeof SWITCHES)[number];

/** Which styles the Styles pane, the Style box and the Styles gallery list and how, by the names its command takes. */
export interface StyleOptions extends Readonly<Record<Switch, boolean>> {
	readonly show: StylesShown;
	readonly sort: StyleOrder;
}

const USUAL_OPTIONS: StyleOptions = {
	show: "Recommended",
	sort: "As Recommended",
	paragraphFormatting: false,
	fontFormatting: false,
	bulletFormatting: false,
	showNextHeading: true,
	hideBuiltInName: false,
	showPreview: false,
	disableLinked: false,
};

const [styleOptions, setStyleOptions] = createSignal(USUAL_OPTIONS);

export { setStyleOptions, styleOptions };

/** The options with those that arguments give in place of the ones before. Throws for a value that one cannot have. */
export function styleOptionsWith(args: Arguments): StyleOptions {
	const before = styleOptions();
	const switches = SWITCHES.map((name) => [name, optionalFlag(args, name) ?? before[name]]);
	return {
		...(Object.fromEntries(switches) as Record<Switch, boolean>),
		show: choice(args, "show", { choices: STYLES_SHOWN, usual: before.show }),
		sort: choice(args, "sort", { choices: STYLE_ORDERS, usual: before.sort }),
	};
}

// The options that a file is saved with

const FILTER = "w:stylePaneFormatFilter";
const ORDER = "w:stylePaneSortMethod";

/** The attributes of the filter, each with its bit in w:val, which older files have alone. */
const FILTER_BITS = {
	allStyles: 0x0001,
	customStyles: 0x0002,
	latentStyles: 0x0004,
	stylesInUse: 0x0008,
	headingStyles: 0x0010,
	numberingStyles: 0x0020,
	tableStyles: 0x0040,
	directFormattingOnRuns: 0x0100,
	directFormattingOnParagraphs: 0x0200,
	directFormattingOnNumbering: 0x0400,
	directFormattingOnTables: 0x0800,
	clearFormatting: 0x1000,
	top3HeadingStyles: 0x2000,
	visibleStyles: 0x4000,
	alternateStyleNames: 0x8000,
} as const;

type FilterName = keyof typeof FILTER_BITS;

/** What the filter reads for each choice of styles. The first that a file has any of tells its choice. */
const SHOWN_FILTERS: readonly (readonly [StylesShown, readonly FilterName[]])[] = [
	["Recommended", ["visibleStyles", "latentStyles"]],
	["In use", ["stylesInUse"]],
	["All styles", ["latentStyles"]],
	["In current document", ["allStyles"]],
];

/** The options that the filter holds under names of its own. */
const FILTERED = [
	["paragraphFormatting", "directFormattingOnParagraphs"],
	["fontFormatting", "directFormattingOnRuns"],
	["bulletFormatting", "directFormattingOnNumbering"],
	["hideBuiltInName", "alternateStyleNames"],
] as const satisfies readonly (readonly [Switch, FilterName])[];

/** The options that no element of the format holds, each with the name it is kept under. */
const KEPT = [
	["showNextHeading", "OpenwareShowNextHeading"],
	["showPreview", "OpenwareShowStylePreview"],
	["disableLinked", "OpenwareDisableLinkedStyles"],
] as const satisfies readonly (readonly [Switch, string])[];

/** What w:val reads for each order, and the words that the standard has for the same. */
const WRITTEN_ORDERS: Readonly<Record<StyleOrder, readonly [string, string]>> = {
	Alphabetical: ["0000", "name"],
	"As Recommended": ["0001", "priority"],
	Font: ["0002", "font"],
	"Based on": ["0003", "basedOn"],
	"By type": ["0004", "type"],
};

function hasFilter(filter: XmlElement | undefined, name: FilterName): boolean {
	const bits = Number.parseInt(filter?.attributes["w:val"] ?? "0", 16);
	return booleanAttribute(filter, `w:${name}`) ?? (bits & FILTER_BITS[name]) !== 0;
}

function savedShown(filter: XmlElement | undefined): StylesShown {
	const saved = SHOWN_FILTERS.find(
		([, [first]]) => first !== undefined && hasFilter(filter, first),
	);
	return saved?.[0] ?? USUAL_OPTIONS.show;
}

function savedOrder(settings: XmlElement | undefined): StyleOrder {
	const written = findChild(settings, ORDER)?.attributes["w:val"] ?? "";
	return (
		STYLE_ORDERS.find((order) => WRITTEN_ORDERS[order].includes(written)) ?? USUAL_OPTIONS.sort
	);
}

/** The options that the document at `main` was saved with, the usual ones where it tells none. */
export function savedStyleOptions(pack: OfficePackage, main: string): StyleOptions {
	const settings = settingsOf(pack, main);
	const filter = findChild(settings, FILTER);
	const filtered = FILTERED.map(([option, name]) => [option, hasFilter(filter, name)]);
	const kept = KEPT.map(([option, name]) => {
		const value = documentVariable(pack, main, name);
		return [option, value === undefined ? USUAL_OPTIONS[option] : value === "1"];
	});
	return {
		...USUAL_OPTIONS,
		...Object.fromEntries([...filtered, ...kept]),
		show: savedShown(filter),
		sort: savedOrder(settings),
	};
}

/** The filter that tells a choice of styles and which formatting is listed with them. */
function writtenFilter(options: StyleOptions): XmlElement {
	const shown = SHOWN_FILTERS.find(([show]) => show === options.show)?.[1] ?? [];
	const switched = FILTERED.flatMap(([option, name]) => (options[option] ? [name] : []));
	const on = new Set<string>([...shown, ...switched, "numberingStyles", "clearFormatting"]);
	const names = Object.entries(FILTER_BITS);
	const bits = names.reduce((sum, [name, bit]) => sum + (on.has(name) ? bit : 0), 0);
	return element(FILTER, {
		"w:val": bits.toString(16).toUpperCase().padStart(4, "0"),
		...Object.fromEntries(names.map(([name]) => [`w:${name}`, on.has(name) ? 1 : 0])),
	});
}

/** The package with the options that the styles of the document at `main` are listed by now. */
export function withStyleOptions(pack: OfficePackage, main: string): OfficePackage {
	const now = styleOptions();
	const saved = savedStyleOptions(pack, main);
	const names = ["show", "sort", ...SWITCHES] as const;
	if (names.every((name) => now[name] === saved[name])) return pack;
	const filtered = withSetting(pack, main, writtenFilter(now));
	const [order] = WRITTEN_ORDERS[now.sort];
	const ordered = withSetting(filtered, main, element(ORDER, { "w:val": order }));
	return KEPT.filter(([option]) => now[option] !== saved[option]).reduce(
		(kept, [option, name]) =>
			withDocumentVariable(kept, main, { name, value: now[option] ? "1" : "0" }),
		ordered,
	);
}
