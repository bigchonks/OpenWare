import { t } from "../text.ts";
import type { ChosenFormat } from "./chosen-format.ts";
import { colourChoices } from "./colour-choices.ts";
import type { Arguments } from "./command.ts";
import type { GivenSettings } from "./paragraph-arguments.ts";
import { OUTLINE_LEVELS, SWITCH_NAMES } from "./paragraph-settings.ts";
import { FONT_STYLE_NAMES, TEXT_SWITCHES, UNDERLINE_NAMES } from "./text-settings.ts";
import { LIGATURE_NAMES, NO_SET, NUMBER_FORM_NAMES, NUMBER_SPACING_NAMES } from "./typography.ts";
import { POINTS_PER_CENTIMETRE } from "./units.ts";

const DECIMALS = 2;
const SHIFTS = ["Normal", "Expanded", "Condensed", "Raised", "Lowered"] as const;

function rounded(value: number): string {
	return String(Number(value.toFixed(DECIMALS)));
}

/** What is told of a setting that has a value, or nothing for one that is left out. */
function told(name: string, value: string | undefined): string[] {
	return value === undefined ? [] : [t("advanced-find.setting", { name, value })];
}

/** What is told of a setting that is on or off. */
function toldSwitch(label: string, on: unknown): string[] {
	if (on === undefined) return [];
	return [on === true ? label : t("changes.not", { value: label })];
}

function inPoints(size: unknown): string | undefined {
	return typeof size === "number" ? t("changes.points", { size: rounded(size) }) : undefined;
}

function inCentimetres(length: number | null | undefined): string | undefined {
	if (typeof length !== "number") return undefined;
	return `${rounded(length / POINTS_PER_CENTIMETRE)} ${t("paragraph.centimetres")}`;
}

/** The way that text is spaced or moved, by its name in the dialog. */
function shiftName(way: unknown): string | undefined {
	const shift = SHIFTS.find((each) => each === way);
	return shift && t(`advanced-find.way-${shift}`);
}

function colourName(colour: string): string {
	return colourChoices().find(({ value }) => value === colour)?.label ?? colour;
}

/** The settings of the Font dialog's Advanced tab. */
function describeSpacing(font: Arguments): string[] {
	const { scale, spacing, spacingBy, position, positionBy, kerning, kerningFrom } = font;
	return [
		...told(t("advanced-find.scale"), typeof scale === "number" ? `${scale}%` : undefined),
		...told(t("advanced-find.spacing"), shiftName(spacing)),
		...told(t("advanced-find.spacingBy"), inPoints(spacingBy)),
		...told(t("advanced-find.position"), shiftName(position)),
		...told(t("advanced-find.positionBy"), inPoints(positionBy)),
		...toldSwitch(t("advanced-find.kerning"), kerning),
		...told(t("advanced-find.kerningFrom"), inPoints(kerningFrom)),
	];
}

/** The OpenType features of the Advanced tab. */
function describeFeatures(font: Arguments): string[] {
	const { ligatures, numberSpacing, numberForms, stylisticSet: set } = font;
	const joined = LIGATURE_NAMES.find((each) => each === ligatures);
	const spaced = NUMBER_SPACING_NAMES.find((each) => each === numberSpacing);
	const formed = NUMBER_FORM_NAMES.find((each) => each === numberForms);
	const setName = set === NO_SET ? t("font-dialog.no-set") : `${set ?? ""}`;
	return [
		...told(t("font-dialog.ligatures"), joined && t(`font-dialog.ligatures-${joined}`)),
		...told(t("font-dialog.number-spacing"), spaced && t(`font-dialog.number-spacing-${spaced}`)),
		...told(t("font-dialog.number-forms"), formed && t(`font-dialog.number-forms-${formed}`)),
		...told(t("font-dialog.stylistic-set"), setName || undefined),
		...toldSwitch(t("font-dialog.alternates"), font.contextualAlternates),
	];
}

function describeFont(font: Arguments): string[] {
	const { underlineColour: line } = font;
	const style = FONT_STYLE_NAMES.find((each) => each === font.style);
	const underline = UNDERLINE_NAMES.find((each) => each === font.underline);
	return [
		...(typeof font.font === "string" ? [font.font] : []),
		...(style === undefined ? [] : [t(`advanced-find.style-${style}`)]),
		...[inPoints(font.size) ?? []].flat(),
		...(typeof font.colour === "string" ? [colourName(font.colour)] : []),
		...told(t("font.underline"), underline && t(`advanced-find.underline-${underline}`)),
		...told(
			t("font-dialog.underline-colour"),
			typeof line === "string" ? colourName(line) : undefined,
		),
		...TEXT_SWITCHES.flatMap((name) => toldSwitch(t(`advanced-find.${name}`), font[name])),
		...describeSpacing(font),
		...describeFeatures(font),
	];
}

function levelName(level: GivenSettings["outlineLevel"]): string | undefined {
	if (level === undefined) return undefined;
	const at = OUTLINE_LEVELS.indexOf(level);
	return at === 0 ? t("paragraph.body-text") : t("paragraph.level", { level: at });
}

function describeParagraph(given: GivenSettings): string[] {
	const { alignment, special, lineSpacing, at, tightWrap } = given;
	const spacing = lineSpacing && t(`paragraph.lines-${lineSpacing}`);
	const wrap = tightWrap && t(`paragraph.wrap-${tightWrap}`);
	return [
		...(alignment === undefined ? [] : [t(`paragraph.alignment-${alignment}`)]),
		...told(t("paragraph.outline-level"), levelName(given.outlineLevel)),
		...told(t("paragraph.left"), inCentimetres(given.left)),
		...told(t("paragraph.right"), inCentimetres(given.right)),
		...told(t("paragraph.special"), special && t(`paragraph.special-${special}`)),
		...told(t("paragraph.by"), inCentimetres(given.by)),
		...told(t("paragraph.before"), inPoints(given.before)),
		...told(t("paragraph.after"), inPoints(given.after)),
		...told(t("paragraph.line-spacing"), spacing),
		...told(t("paragraph.at"), typeof at === "number" ? rounded(at) : undefined),
		...told(t("paragraph.tight-wrap"), wrap),
		...SWITCH_NAMES.flatMap((name) => toldSwitch(t(`paragraph.${name}`), given[name])),
	];
}

/** What is told of formatting, setting by setting, such as Bold, Red. */
export function describeSettings({
	font = {},
	paragraph = {},
	style,
	highlight,
}: ChosenFormat): string {
	return [
		...describeFont(font),
		...describeParagraph(paragraph),
		...told(t("styles.style"), style),
		...toldSwitch(t("advanced-find.highlight"), highlight),
	].join(", ");
}

/** What the dialog tells of the formatting chosen for a box, such as Format: Bold, Red, or "" for none. */
export function describeFormat(format: ChosenFormat): string {
	const values = describeSettings(format);
	return values === "" ? "" : t("advanced-find.chosen", { values });
}
