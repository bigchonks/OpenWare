/** The formatting of text that the Font dialog sets, but for its font and colours. */
interface Look {
	readonly size: number;
	readonly bold: boolean;
	readonly italic: boolean;
	/** noStrike, sngStrike or dblStrike. */
	readonly strike: string;
	/** In percent of the text's size, above the line where positive. */
	readonly offset: number;
	readonly caps: string;
	readonly isLevel: boolean;
	/** In points, narrower than usual where negative. */
	readonly spacing: number;
	/** The smallest size kerned, or 0 for none. */
	readonly kerning: number;
}

export type FontStyle = "Regular" | "Italic" | "Bold" | "Bold Italic";
export type SpacingKind = "Normal" | "Expanded" | "Condensed";

/** What the Font dialog shows of text, but for its font and colours. */
interface FontSettings {
	readonly style: FontStyle;
	readonly size: number;
	readonly strikethrough: boolean;
	readonly doubleStrikethrough: boolean;
	readonly superscript: boolean;
	readonly subscript: boolean;
	readonly offset: number;
	readonly smallCaps: boolean;
	readonly allCaps: boolean;
	readonly equaliseHeight: boolean;
	readonly spacing: SpacingKind;
	readonly by: number;
	readonly kerning: boolean;
	readonly kerningFrom: number;
}

/** Settings a person gave, those left out undefined. */
type TypedSettings = { readonly [Name in keyof FontSettings]?: FontSettings[Name] | undefined };

type Side = "above" | "below" | "none";

/** The offsets that checking Superscript and Subscript gives. */
const USUAL_ABOVE = 30;
const USUAL_BELOW = -25;

/** The points that Expanded and Condensed space characters by, and the smallest size kerned, until a person says. */
const USUAL_BY = 1;
const USUAL_KERNING = 12;

/** Whether each of two checkboxes that exclude each other is checked, for text that is `now`, once a person checked or cleared them as `typed`. */
function checkedPair(
	now: string,
	[first, second]: readonly [string, string],
	typed: readonly [boolean | undefined, boolean | undefined],
): [boolean, boolean] {
	const [isFirst, isSecond] = typed;
	if (isSecond) return [false, true];
	if (isFirst) return [true, false];
	return [now === first && isFirst !== false, now === second && isSecond !== false];
}

function sideOf(offset: number): Side {
	if (offset === 0) return "none";
	return offset > 0 ? "above" : "below";
}

/** The offset of text that Superscript or Subscript was checked or cleared for: their usual one, unless it was there already. */
function checkedOffset({ offset }: Look, { superscript, subscript }: TypedSettings): number {
	const [isAbove, isBelow] = checkedPair(
		sideOf(offset),
		["above", "below"],
		[superscript, subscript],
	);
	if (isBelow) return subscript ? USUAL_BELOW : offset;
	if (isAbove) return superscript ? USUAL_ABOVE : offset;
	return 0;
}

/** Whether the text is above or below the line, and how far. Which of the two an offset is tells its sign; 0 leaves the checkboxes as they were. */
function offsetSettings(look: Look, typed: TypedSettings) {
	const checked = checkedOffset(look, typed);
	const side = sideOf(typed.offset || checked);
	return {
		superscript: side === "above",
		subscript: side === "below",
		offset: typed.offset ?? checked,
	};
}

function spacingKind({ spacing }: Look, typed: TypedSettings): SpacingKind {
	if (typed.spacing !== undefined) return typed.spacing;
	if (spacing < 0) return "Condensed";
	return spacing > 0 || typed.by ? "Expanded" : "Normal";
}

function spacingSettings(look: Look, typed: TypedSettings) {
	const spacing = spacingKind(look, typed);
	if (spacing === "Normal") return { spacing, by: 0 };
	return { spacing, by: typed.by ?? (Math.abs(look.spacing) || USUAL_BY) };
}

function kerningSettings({ kerning }: Look, typed: TypedSettings) {
	return {
		kerning: typed.kerning ?? (kerning > 0 || typed.kerningFrom !== undefined),
		kerningFrom: typed.kerningFrom ?? (kerning || USUAL_KERNING),
	};
}

function styleOf({ bold, italic }: Look): FontStyle {
	if (bold) return italic ? "Bold Italic" : "Bold";
	return italic ? "Italic" : "Regular";
}

/** The settings of text that looks as `look` once `typed` is typed into the dialog. */
export function fontSettings(look: Look, typed: TypedSettings): FontSettings {
	const [strikethrough, doubleStrikethrough] = checkedPair(
		look.strike,
		["sngStrike", "dblStrike"],
		[typed.strikethrough, typed.doubleStrikethrough],
	);
	const [smallCaps, allCaps] = checkedPair(
		look.caps,
		["small", "all"],
		[typed.smallCaps, typed.allCaps],
	);
	return {
		style: typed.style ?? styleOf(look),
		size: typed.size ?? look.size,
		strikethrough,
		doubleStrikethrough,
		...offsetSettings(look, typed),
		smallCaps,
		allCaps,
		equaliseHeight: typed.equaliseHeight ?? look.isLevel,
		...spacingSettings(look, typed),
		...kerningSettings(look, typed),
	};
}
