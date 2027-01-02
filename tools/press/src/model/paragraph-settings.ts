import { type Alignment, alignmentProperty } from "./alignment-property.ts";
import { type Indent, withIndentMoved } from "./indents.ts";
import { type Direction, turnedIndent } from "./paragraph-direction.ts";
import type { ParagraphLook } from "./paragraph-look.ts";
import { withProperty } from "./properties.ts";
import { spaceBeside, withSpacing, writtenLines } from "./spacing.ts";
import { BODY_LEVEL } from "./style-catalog.ts";
import { twipsOf } from "./units.ts";
import { element, type XmlElement } from "./xml.ts";

export const ALIGNMENTS = ["Left", "Centred", "Right", "Justified", "Distributed"] as const;

export const OUTLINE_LEVELS = [
	...["Body Text", "Level 1", "Level 2", "Level 3", "Level 4"],
	...["Level 5", "Level 6", "Level 7", "Level 8", "Level 9"],
] as const;

export const SPECIAL_INDENTS = ["(none)", "First line", "Hanging"] as const;

export const LINE_SPACINGS = [
	...(["Single", "1.5 lines", "Double"] as const),
	...(["At least", "Exactly", "Multiple"] as const),
] as const;

export const TIGHT_WRAPS = [
	...(["None", "All", "First and Last Lines"] as const),
	...(["First Line Only", "Last Line Only"] as const),
] as const;

export type OutlineLevel = (typeof OUTLINE_LEVELS)[number];
type SpecialIndent = (typeof SPECIAL_INDENTS)[number];
type LineSpacing = (typeof LINE_SPACINGS)[number];

/** The settings that are on or off, each with the property that holds it. */
const SWITCHES = {
	collapsed: "w15:collapsed",
	mirrorIndents: "w:mirrorIndents",
	noSpaceSameStyle: "w:contextualSpacing",
	widowControl: "w:widowControl",
	keepWithNext: "w:keepNext",
	keepLinesTogether: "w:keepLines",
	pageBreakBefore: "w:pageBreakBefore",
	suppressLineNumbers: "w:suppressLineNumbers",
	dontHyphenate: "w:suppressAutoHyphens",
} as const;

export type SwitchName = keyof typeof SWITCHES;

/** The names of the settings that are on or off. */
export const SWITCH_NAMES = Object.keys(SWITCHES) as readonly SwitchName[];

/** What the Paragraph dialog sets of a paragraph, by the names its command takes. Lengths are points. */
export interface ParagraphSettings extends Readonly<Record<SwitchName, boolean>> {
	readonly alignment: (typeof ALIGNMENTS)[number];
	readonly outlineLevel: OutlineLevel;
	readonly left: number;
	readonly right: number;
	readonly special: SpecialIndent;
	/** How far the special indent goes, or null without one. */
	readonly by: number | null;
	readonly before: number;
	readonly after: number;
	readonly lineSpacing: LineSpacing;
	/** The lines of Multiple or the points of At least and Exactly, or null for the others. */
	readonly at: number | null;
	readonly tightWrap: (typeof TIGHT_WRAPS)[number];
}

/** The settings with null for those that are blank, as where paragraphs differ. */
export type ShownSettings = {
	readonly [Name in keyof ParagraphSettings]: ParagraphSettings[Name] | null;
};

const ALIGNED: Readonly<Record<ParagraphSettings["alignment"], Alignment>> = {
	Left: "left",
	Centred: "centre",
	Right: "right",
	Justified: "justified",
	Distributed: "distributed",
};

/** What w:textboxTightWrap calls each choice. */
const WRITTEN_WRAPS: Readonly<Record<ParagraphSettings["tightWrap"], string>> = {
	None: "none",
	All: "allLines",
	"First and Last Lines": "firstAndLastLine",
	"First Line Only": "firstLineOnly",
	"Last Line Only": "lastLineOnly",
};

/** The multiples of single spacing that have a name of their own, which take no number. */
const NAMED_LINES = new Map<LineSpacing | null, number>([
	["Single", 1],
	["1.5 lines", 1.5],
	["Double", 2],
]);

/** How far a special indent goes, and what each line spacing takes, where no number says. */
const USUAL_BY = 36;
const USUAL_LINES = 1.16;
const USUAL_HEIGHT = 12;

// Reading

function keyOf<Key extends string>(values: Readonly<Record<Key, string>>, value: string) {
	return (Object.keys(values) as Key[]).find((key) => values[key] === value);
}

function shownIndent({ left, right, firstLine }: Indent) {
	const by = firstLine === 0 ? null : Math.abs(firstLine);
	const special: SpecialIndent = firstLine < 0 ? "Hanging" : "First line";
	return { left, right, special: by === null ? ("(none)" as const) : special, by };
}

/** The line spacing by its name in the dialog, multiples to the two decimals that it shows. */
function shownLines({ rule, value }: ParagraphLook["spacing"]["line"]) {
	if (rule === "exactly") return { lineSpacing: "Exactly", at: value } as const;
	if (rule === "at-least") return { lineSpacing: "At least", at: value } as const;
	const named = [...NAMED_LINES].find(([, lines]) => lines === value)?.[0];
	if (named) return { lineSpacing: named, at: null };
	return { lineSpacing: "Multiple", at: Number(value.toFixed(2)) } as const;
}

/** The settings that a paragraph with a look has. */
export function settingsOf(look: ParagraphLook): ParagraphSettings {
	return {
		alignment: keyOf(ALIGNED, look.align) ?? "Left",
		outlineLevel: OUTLINE_LEVELS[look.outline ?? 0] ?? "Body Text",
		collapsed: look.collapsed,
		...shownIndent(look.indent),
		mirrorIndents: look.mirrorIndents,
		before: look.spacing.before,
		after: look.spacing.after,
		...shownLines(look.spacing.line),
		noSpaceSameStyle: look.contextualSpacing,
		widowControl: look.widowControl,
		keepWithNext: look.keepNext,
		keepLinesTogether: look.keepLines,
		pageBreakBefore: look.pageBreakBefore,
		suppressLineNumbers: look.suppressLineNumbers,
		dontHyphenate: look.dontHyphenate,
		tightWrap: keyOf(WRITTEN_WRAPS, look.tightWrap) ?? "None",
	};
}

// Changing

type SpecialPair = Pick<ShownSettings, "special" | "by">;
type LinePair = Pick<ShownSettings, "lineSpacing" | "at">;

/** The special indent once some of it is typed: a distance alone makes it a first line's. */
function withSpecialTyped(before: SpecialPair, typed: Partial<ParagraphSettings>): SpecialPair {
	const hasNone = before.special === "(none)" && typed.by !== undefined;
	const special = typed.special ?? (hasNone ? "First line" : before.special);
	if (special === "(none)") return { special, by: null };
	const usual = special === before.special ? before.by : USUAL_BY;
	return { special, by: typed.by ?? usual };
}

/** The line spacing once some of it is typed: a number alone makes a named one Multiple. */
function withLinesTyped(before: LinePair, typed: Partial<ParagraphSettings>): LinePair {
	const isNamed = NAMED_LINES.has(before.lineSpacing) && typed.at !== undefined;
	const lineSpacing = typed.lineSpacing ?? (isNamed ? "Multiple" : before.lineSpacing);
	if (NAMED_LINES.has(lineSpacing)) return { lineSpacing, at: null };
	const usual = lineSpacing === "Multiple" ? USUAL_LINES : USUAL_HEIGHT;
	return { lineSpacing, at: typed.at ?? (lineSpacing === before.lineSpacing ? before.at : usual) };
}

/** Settings with others typed over them, and what those bring along. */
export function withTyped<Settings extends ShownSettings>(
	before: Settings,
	typed: Partial<ParagraphSettings>,
): Settings {
	return {
		...before,
		...typed,
		...withSpecialTyped(before, typed),
		...withLinesTyped(before, typed),
	};
}

// Writing

/** One step of writing settings: the properties of a paragraph that runs in a direction, with what differs between two settings. */
type Writer = (
	own: XmlElement,
	before: ParagraphSettings,
	after: ParagraphSettings,
	direction: Direction,
) => XmlElement;

function indentOf({ left, right, special, by }: ParagraphSettings): Indent {
	const distance = by ?? 0;
	return { left, right, firstLine: special === "Hanging" ? -distance : distance };
}

/** The attributes of w:spacing that set the space between lines. */
function lineAttributes({ lineSpacing, at }: ParagraphSettings): Record<string, string | number> {
	const lines = NAMED_LINES.get(lineSpacing) ?? at ?? USUAL_LINES;
	if (lineSpacing === "At least") return { "w:line": twipsOf(lines), "w:lineRule": "atLeast" };
	if (lineSpacing === "Exactly") return { "w:line": twipsOf(lines), "w:lineRule": "exact" };
	return { "w:line": writtenLines(lines), "w:lineRule": "auto" };
}

const writeSpacing: Writer = (own, before, after) => {
	const hasLines = before.lineSpacing !== after.lineSpacing || before.at !== after.at;
	const set = {
		...(before.before === after.before ? {} : spaceBeside("before", after.before)),
		...(before.after === after.after ? {} : spaceBeside("after", after.after)),
		...(hasLines ? lineAttributes(after) : {}),
	};
	return Object.keys(set).length === 0 ? own : withSpacing(own, set);
};

const writeSwitches: Writer = (own, before, after) => {
	const changed = SWITCH_NAMES.filter((name) => before[name] !== after[name]);
	return changed.reduce((written, name) => {
		const value = after[name] ? undefined : 0;
		return withProperty(written, element(SWITCHES[name], { "w:val": value }));
	}, own);
};

const writeAlignment: Writer = (own, before, after, direction) =>
	before.alignment === after.alignment
		? own
		: withProperty(own, alignmentProperty(ALIGNED[after.alignment], direction));

const writeOutline: Writer = (own, before, after) => {
	if (before.outlineLevel === after.outlineLevel) return own;
	const level = OUTLINE_LEVELS.indexOf(after.outlineLevel);
	const written = level < 1 ? BODY_LEVEL : level - 1;
	return withProperty(own, element("w:outlineLvl", { "w:val": written }));
};

const writeWrap: Writer = (own, before, after) => {
	if (before.tightWrap === after.tightWrap) return own;
	const property = element("w:textboxTightWrap", { "w:val": WRITTEN_WRAPS[after.tightWrap] });
	return withProperty(own, property);
};

const writeIndent: Writer = (own, before, after, direction) =>
	withIndentMoved(
		own,
		turnedIndent(indentOf(before), direction),
		turnedIndent(indentOf(after), direction),
	);

const WRITERS: readonly Writer[] = [
	writeAlignment,
	writeOutline,
	writeIndent,
	writeSpacing,
	writeSwitches,
	writeWrap,
];

/** The properties that a paragraph or a style sets itself, a w:pPr, with what differs between two settings of one that runs in a direction. */
export function withSettings(
	own: XmlElement,
	before: ParagraphSettings,
	after: ParagraphSettings,
	direction: Direction,
): XmlElement {
	return WRITERS.reduce((written, write) => write(written, before, after, direction), own);
}
