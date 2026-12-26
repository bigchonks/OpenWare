import { cssColour } from "../../../shared/css-colour.ts";
import { fontFamily } from "../../../shared/font-family.ts";

interface Colour {
	readonly hex: string;
	readonly transparency: number;
}

interface Shadow {
	readonly across: number;
	readonly down: number;
	readonly blur: number;
	readonly colour: Colour;
}

interface Format {
	readonly font: string;
	readonly size: number;
	readonly bold: boolean;
	readonly italic: boolean;
	readonly underline: string;
	readonly underlineColour: Colour | null;
	readonly strike: string;
	readonly colour: Colour;
	readonly highlight: Colour | null;
	readonly shadow: Shadow | null;
	readonly offset: number;
	readonly caps: "none" | "small" | "all";
	readonly spacing: number;
	readonly kerning: number;
}

/** What is left of the size of text as it is drawn. */
interface Scales {
	/** After shrinking the text to fit its object. */
	readonly scale: number;
	/** And after raising or lowering it. */
	readonly raisedScale: number;
}

type Style = Readonly<Record<string, string>>;

/** How CSS draws the underlines it has a style for besides solid, by how what a:rPr's u calls them starts. */
const UNDERLINES: readonly (readonly [start: RegExp, style: string])[] = [
	[/^dbl/, "double"],
	[/^dotted/, "dotted"],
	[/^(dash|dot)/, "dashed"],
	[/^wavy/, "wavy"],
];

/** How thick a heavy underline is, as a share of the text's size. */
const HEAVY = "0.12em";

function underlineStyle({ underline, underlineColour }: Format): Style {
	return {
		"text-decoration-line": "underline",
		"text-decoration-style": UNDERLINES.find(([start]) => start.test(underline))?.[1] ?? "solid",
		"text-decoration-thickness": /heavy$/i.test(underline) ? HEAVY : "auto",
		"text-decoration-color": underlineColour === null ? "currentcolor" : cssColour(underlineColour),
	};
}

function strikeStyle({ strike }: Format): Style {
	return {
		"text-decoration-line": "line-through",
		"text-decoration-style": strike === "dblStrike" ? "double" : "solid",
	};
}

/** The lines under and through text, each of which has an element of its own, as one has a single style for all of its lines. */
function ruleStyles(format: Format): Style[] {
	return [
		...(format.underline === "none" ? [] : [underlineStyle(format)]),
		...(format.strike === "noStrike" ? [] : [strikeStyle(format)]),
	];
}

/** Text above or below the line, which leaves its line as high as it is. */
function raisedStyle({ offset, size }: Format, { scale, raisedScale }: Scales): Style {
	return {
		position: "relative",
		"inset-block-end": `${(offset / 100) * size * scale}px`,
		"font-size": `${size * raisedScale}px`,
	};
}

/** A shadow as CSS's text-shadow writes it. */
function textShadow({ across, down, blur, colour }: Shadow): string {
	return `${across}px ${down}px ${blur}px ${cssColour(colour)}`;
}

function baseStyle(format: Format, scale: number): Style {
	const isKerned = format.kerning > 0 && format.size >= format.kerning;
	return {
		"font-family": `"${fontFamily(format.font)}", sans-serif`,
		"font-size": `${format.size * scale}px`,
		"font-weight": format.bold ? "bold" : "normal",
		"font-style": format.italic ? "italic" : "normal",
		"font-kerning": isKerned ? "normal" : "none",
		"letter-spacing": `${format.spacing * scale}px`,
		"text-transform": format.caps === "none" ? "none" : "uppercase",
		color: cssColour(format.colour),
		"background-color": format.highlight === null ? "transparent" : cssColour(format.highlight),
		"text-shadow": format.shadow === null ? "none" : textShadow(format.shadow),
	};
}

/**
 * How text of a format is drawn, as the CSS properties of elements in each other, the outermost
 * first. Most text takes one.
 */
export function runLayers(format: Format, scales: Scales): readonly Style[] {
	const base = baseStyle(format, scales.scale);
	const [rule = {}, ...others] = ruleStyles(format);
	const inner =
		format.offset === 0
			? [{ ...base, ...rule }]
			: [base, { ...raisedStyle(format, scales), ...rule }];
	return [...inner, ...others];
}
