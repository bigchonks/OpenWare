import {
	builtInStyle,
	type DefaultLook,
	USUAL_DEFAULTS,
	writeDefaults,
	writeUsualStyle,
} from "./built-in-styles.ts";
import type { StyleLook, ThemedColour } from "./style-catalog.ts";
import type { Theme } from "./theme.ts";
import { element, type XmlElement } from "./xml.ts";

/** The styles that the built-in sets tell apart. */
type SetStyle = "Title" | "Subtitle" | "Heading 1" | "Heading 2" | "Heading 3";

/** A built-in style set: the defaults of a document, and what its styles set over their usual looks. */
interface StyleSetLook {
	readonly defaults: DefaultLook;
	readonly styles: Readonly<Partial<Record<SetStyle, StyleLook>>>;
}

const TEXT_1: ThemedColour = { theme: "text1" };
const TEXT_2: ThemedColour = { theme: "text2" };
const PAPER: ThemedColour = { theme: "background1" };
const ACCENT_1: ThemedColour = { theme: "accent1" };
const ACCENT_2: ThemedColour = { theme: "accent2" };
/** Accent 1, Lighter 80%. */
const PALE_ACCENT: ThemedColour = { theme: "accent1", tint: "33" };

/** The look of three headings that differ in their sizes and the space before them. */
function headings(
	look: StyleLook,
	sizes: readonly [number, number, number],
	before: readonly [number, number, number],
) {
	return {
		"Heading 1": { ...look, size: sizes[0], before: before[0] },
		"Heading 2": { ...look, size: sizes[1], before: before[1] },
		"Heading 3": { ...look, size: sizes[2], before: before[2] },
	} as const;
}

function ledger(): StyleSetLook {
	const marked = headings({ bold: true, colour: ACCENT_1, after: 4 }, [16, 13, 11], [14, 10, 8]);
	return {
		defaults: { size: 11, after: 6, lines: 1.1 },
		styles: {
			Title: { size: 24, bold: true, colour: TEXT_1 },
			Subtitle: { size: 13, colour: TEXT_2 },
			...marked,
			"Heading 1": {
				...marked["Heading 1"],
				rules: { sides: ["bottom"], width: 0.75, space: 1 },
			},
		},
	};
}

function broadsheet(): StyleSetLook {
	const rules = { sides: ["top", "bottom"], width: 1, space: 6 } as const;
	return {
		defaults: { size: 11, after: 8, lines: 1.2 },
		styles: {
			Title: { size: 32, centred: true, colour: TEXT_1, rules },
			Subtitle: { size: 14, italic: true, centred: true, colour: TEXT_2 },
			...headings({ bold: true, colour: TEXT_1, after: 4 }, [18, 14, 12], [16, 12, 10]),
		},
	};
}

function banner(): StyleSetLook {
	const beside = { before: 12, after: 6 };
	return {
		defaults: { size: 11, after: 8, lines: 1.15 },
		styles: {
			Title: { size: 30, bold: true, colour: ACCENT_1 },
			"Heading 1": { ...beside, size: 14, bold: true, colour: PAPER, behind: ACCENT_1 },
			"Heading 2": { ...beside, size: 13, colour: TEXT_1, behind: PALE_ACCENT },
			"Heading 3": { ...beside, size: 12, bold: true, colour: ACCENT_1 },
		},
	};
}

function manuscript(): StyleSetLook {
	const plain = { size: 12, colour: TEXT_1 };
	const heading = { ...plain, bold: true, before: 0, after: 0 };
	return {
		defaults: { size: 12, after: 0, lines: 2 },
		styles: {
			Title: { ...plain, bold: true, centred: true },
			Subtitle: { ...plain, centred: true },
			"Heading 1": { ...heading, centred: true },
			"Heading 2": heading,
			"Heading 3": { ...heading, italic: true },
		},
	};
}

function memo(): StyleSetLook {
	return {
		defaults: { size: 10, after: 4, lines: 1 },
		styles: {
			Title: { size: 18, bold: true, colour: TEXT_1 },
			Subtitle: { size: 11, colour: TEXT_1 },
			...headings({ bold: true, colour: TEXT_1, after: 2 }, [13, 11, 10], [10, 8, 6]),
		},
	};
}

function centreline(): StyleSetLook {
	const heading = { centred: true, before: 18, after: 6 };
	return {
		defaults: { size: 12, after: 10, lines: 1.25 },
		styles: {
			Title: { size: 34, centred: true, colour: TEXT_2 },
			Subtitle: { size: 16, centred: true, colour: TEXT_2 },
			"Heading 1": { ...heading, size: 20, colour: ACCENT_1 },
			"Heading 2": { ...heading, size: 16, colour: ACCENT_1 },
			"Heading 3": { ...heading, size: 14, italic: true, colour: TEXT_2 },
		},
	};
}

function capitals(): StyleSetLook {
	const spaced = { capitals: true, spread: 1, colour: ACCENT_2 };
	const beside = { before: 14, after: 4 };
	return {
		defaults: { size: 11, after: 8, lines: 1.2 },
		styles: {
			Title: { ...spaced, size: 26 },
			Subtitle: { size: 13, colour: TEXT_2 },
			"Heading 1": { ...spaced, ...beside, size: 14 },
			"Heading 2": { ...beside, size: 12, capitals: true, colour: TEXT_1 },
			"Heading 3": { ...beside, size: 12, smallCaps: true, colour: TEXT_1 },
		},
	};
}

const STYLE_SETS = {
	Openware: { defaults: USUAL_DEFAULTS, styles: {} },
	Ledger: ledger(),
	Broadsheet: broadsheet(),
	Banner: banner(),
	Manuscript: manuscript(),
	Memo: memo(),
	Centreline: centreline(),
	Capitals: capitals(),
} as const satisfies Readonly<Record<string, StyleSetLook>>;

export type StyleSetName = keyof typeof STYLE_SETS;

/** The style set of a new document. */
export const USUAL_SET: StyleSetName = "Openware";

const SET_STYLES: readonly SetStyle[] = [
	"Title",
	"Subtitle",
	"Heading 1",
	"Heading 2",
	"Heading 3",
];

/** The built-in style sets, in the order of their menu. */
export const STYLE_SET_NAMES = Object.keys(STYLE_SETS) as readonly StyleSetName[];

export function isStyleSetName(name: string): name is StyleSetName {
	return Object.hasOwn(STYLE_SETS, name);
}

/** A built-in style set in a theme, as the root of a styles part with the defaults and the styles that it tells apart. */
export function builtInStyleSet(name: StyleSetName, theme: Theme): XmlElement {
	const { defaults, styles }: StyleSetLook = STYLE_SETS[name];
	const written = SET_STYLES.flatMap((each) => {
		const usual = builtInStyle(each);
		return usual === undefined ? [] : writeUsualStyle({ ...usual, ...styles[each] }, theme);
	});
	return element("w:styles", {}, [writeDefaults(defaults), ...written]);
}
