import { cssColour } from "../../../shared/css-colour.ts";

interface Colour {
	readonly hex: string;
	readonly transparency: number;
}

/** A border of a table's cell. Its width is in points. */
interface Border {
	readonly colour: Colour | null;
	readonly gradient: { readonly stops: readonly { readonly colour: Colour }[] } | null;
	readonly width: number;
	readonly dash: string;
	readonly compound: string;
}

type Borders = Readonly<Record<"left" | "right" | "top" | "bottom", Border>>;

/** How CSS draws a border's dashes, or its compound lines where it has several. */
function lineStyle({ dash, compound }: Border): string {
	if (dash === "solid") return compound === "sng" ? "solid" : "double";
	return dash.toLowerCase().endsWith("dot") && !dash.includes("Dash") ? "dotted" : "dashed";
}

function borderOf(border: Border): string {
	// CSS borders have one colour.
	const colour = border.colour ?? border.gradient?.stops[0]?.colour;
	if (colour === undefined || border.width === 0) return "none";
	return `${border.width}px ${lineStyle(border)} ${cssColour(colour)}`;
}

/** How the borders of a cell are drawn, as CSS properties of a box over it: each is centred on the cell's edge, as the next cell shares it. */
export function borderStyle({ left, right, top, bottom }: Borders): Record<string, string> {
	const outside = [top, right, bottom, left].map(({ width }) => `${-width / 2}px`);
	return {
		inset: outside.join(" "),
		"border-left": borderOf(left),
		"border-right": borderOf(right),
		"border-top": borderOf(top),
		"border-bottom": borderOf(bottom),
	};
}
