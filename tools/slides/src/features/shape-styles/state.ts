import type { SlidesColour } from "@openware/tool-sdk/headless";
import { givenText } from "../../model/arguments.ts";
import { changeObjects } from "../../model/change-objects.ts";
import { colourInside, themeColour } from "../../model/colour.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { currentSlide } from "../../model/document.ts";
import { type DrawnFill, referencedFill } from "../../model/fill.ts";
import { type DrawnLine, readLine } from "../../model/line.ts";
import { THEME_COLOURS } from "../../model/named-colour.ts";
import { selectedShapes } from "../../model/object-selection.ts";
import { withStyle } from "../../model/shape-fill.ts";
import { filledStyle, schemeColour, shapeStyle } from "../../model/shape-style.ts";
import { childElements, element, findChild, type XmlElement } from "../../model/xml.ts";
import { commonValue } from "../../shared/common-value.ts";
import { t } from "../../text.ts";

type TextKey = Parameters<typeof t>[0];

/** A style in every colour of the gallery, by the name commands take before the colour's. */
interface StyleKind {
	readonly name: string;
	readonly label: TextKey;
	/** The p:style that draws a shape so in the theme's colour `colour`, such as accent1. */
	style(colour: string): XmlElement;
}

/** A style of the gallery. */
export interface ShapeStyle {
	/** As commands take it, such as Coloured Fill - Accent 2. */
	readonly name: string;
	readonly kind: TextKey;
	readonly colour: TextKey;
	readonly element: XmlElement;
}

/** The theme's light and dark colours. */
const LIGHT = "lt1";
const DARK = "dk1";

/** The colours of the gallery's columns, by the names commands take. */
const COLOURS: readonly (readonly [string, { scheme: string; label: TextKey }])[] = [
	["Dark 1", { scheme: DARK, label: "colour.dark-1" }],
	...Object.entries(THEME_COLOURS).filter(([name]) => name.startsWith("Accent")),
];

/** A format of the theme as a kind of style uses it: in the style's own colour unless `colour` names another, with `changes` made to it. */
interface KindFormat {
	/** Its place in the theme's list from 1, or 0 for none. */
	readonly index: number;
	readonly colour?: string;
	readonly changes?: readonly XmlElement[];
}

/** What a kind of style takes from the theme. */
interface KindFormats {
	readonly line: KindFormat;
	readonly fill: KindFormat;
	readonly effect: KindFormat;
	/** The colour of the text, or undefined for the style's own. */
	readonly text?: string;
}

/** Makes the p:style of a kind in each colour from the theme's formats it uses. */
function styled({ line, fill, effect, text }: KindFormats): StyleKind["style"] {
	return (own) => {
		const reference = ({ index, colour = own, changes = [] }: KindFormat) => ({
			index,
			colour: schemeColour(colour, ...changes),
		});
		return shapeStyle({
			line: reference(line),
			fill: reference(fill),
			effect: reference(effect),
			text: schemeColour(text ?? own),
		});
	};
}

const NONE: KindFormat = { index: 0 };
const HALF_TRANSPARENT = element("a:alpha", { val: 50_000 });

/** The rows of the gallery's Theme Styles. */
const THEME_KINDS: readonly StyleKind[] = [
	{
		name: "Coloured Outline",
		label: "shape-styles.coloured-outline",
		style: styled({
			line: { index: 2 },
			fill: { index: 1, colour: LIGHT },
			effect: NONE,
			text: DARK,
		}),
	},
	{ name: "Coloured Fill", label: "shape-styles.coloured-fill", style: filledStyle },
	{
		name: "Light 1 Outline, Coloured Fill",
		label: "shape-styles.light-outline",
		style: styled({
			line: { index: 3, colour: LIGHT },
			fill: { index: 1 },
			effect: { index: 1 },
			text: LIGHT,
		}),
	},
	{
		name: "Subtle Effect",
		label: "shape-styles.subtle",
		style: styled({ line: { index: 1 }, fill: { index: 2 }, effect: { index: 1 }, text: DARK }),
	},
	{
		name: "Moderate Effect",
		label: "shape-styles.moderate",
		style: styled({ line: { index: 1 }, fill: { index: 3 }, effect: { index: 2 }, text: LIGHT }),
	},
	{
		name: "Intense Effect",
		label: "shape-styles.intense",
		style: styled({ line: NONE, fill: { index: 3 }, effect: { index: 3 }, text: LIGHT }),
	},
];

/** The rows of its Presets. */
const PRESET_KINDS: readonly StyleKind[] = [
	{
		name: "Transparent",
		label: "shape-styles.transparent",
		style: styled({ line: NONE, fill: NONE, effect: NONE }),
	},
	{
		name: "Transparent, Coloured Outline",
		label: "shape-styles.transparent-outline",
		style: styled({ line: { index: 2 }, fill: NONE, effect: NONE }),
	},
	{
		name: "Semi-transparent, No Outline",
		label: "shape-styles.semi-transparent",
		style: styled({
			line: NONE,
			fill: { index: 1, changes: [HALF_TRANSPARENT] },
			effect: NONE,
			text: DARK,
		}),
	},
	{
		name: "Coloured Fill, No Outline",
		label: "shape-styles.coloured-fill-no-outline",
		style: styled({ line: NONE, fill: { index: 1 }, effect: NONE, text: LIGHT }),
	},
	{
		name: "Gradient Fill, No Outline",
		label: "shape-styles.gradient-fill",
		style: styled({ line: NONE, fill: { index: 3 }, effect: NONE, text: LIGHT }),
	},
];

/** A row of the gallery: a kind of style in every colour. */
function rowOf({ name, label, style }: StyleKind): ShapeStyle[] {
	return COLOURS.map(([colourName, colour]) => ({
		name: `${name} - ${colourName}`,
		kind: label,
		colour: colour.label,
		element: style(colour.scheme),
	}));
}

/** The gallery's groups of styles, in rows. */
export const styleGroups = [
	{ label: "shape-styles.theme", rows: THEME_KINDS.map(rowOf) },
	{ label: "shape-styles.presets", rows: PRESET_KINDS.map(rowOf) },
] as const satisfies readonly { label: TextKey; rows: readonly (readonly ShapeStyle[])[] }[];

const STYLES: readonly ShapeStyle[] = styleGroups.flatMap(({ rows }) => rows.flat());

/** What tells a p:style from the others of the gallery: the format and the colour that each reference names. The colour of no format says nothing. */
function styleKey(style: XmlElement | undefined): string {
	const references = childElements(style).map((reference) => {
		const { idx = "0" } = reference.attributes;
		const [colour] = childElements(reference);
		return idx === "0" ? idx : `${idx} ${colour?.attributes.val}`;
	});
	return references.join(", ");
}

const NAMES_BY_KEY = new Map(STYLES.map((style) => [styleKey(style.element), style.name]));

/** The name of the gallery's style that the selected shapes have in common, or undefined when they have none. */
export function shownStyle(): string | undefined {
	const styles = selectedShapes().map(({ source }) => findChild(source, "p:style"));
	return commonValue(styles.map((style) => NAMES_BY_KEY.get(styleKey(style))));
}

/** How a style draws a shape on the current slide. */
interface StyleLook {
	readonly fill: DrawnFill;
	readonly line: DrawnLine;
	readonly text: SlidesColour;
}

/** What the gallery draws of a style, or undefined while no slide shows. */
export function styleLook(style: ShapeStyle): StyleLook | undefined {
	const colours = currentSlide()?.colours;
	if (colours === undefined) return undefined;
	const reference = (name: string) => findChild(style.element, name);
	return {
		fill: referencedFill(reference("a:fillRef"), colours),
		line: readLine(undefined, reference("a:lnRef"), colours),
		text: colourInside(reference("a:fontRef"), colours) ?? themeColour("tx1", colours),
	};
}

function applyStyle(args: Arguments): void {
	const name = givenText(args, "style");
	const style = STYLES.find((each) => each.name === name);
	if (style === undefined) throw new Error(t("problem.no-shape-style", { name }));
	const items = selectedShapes().map((object) => ({ object }));
	changeObjects(items, (shape) => withStyle(shape, style.element));
}

export const commands: Commands = {
	"shape.style": { run: applyStyle, disabled: () => selectedShapes().length === 0 },
};
