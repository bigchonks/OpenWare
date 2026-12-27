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

/** How wide a border is drawn, and the CSS that draws it. Where there is none, a thin dashed line in the colour `gridline` may stand for it. */
function borderOf(border: Border, gridline: string | undefined): { width: number; css: string } {
	// CSS borders have one colour.
	const colour = border.colour ?? border.gradient?.stops[0]?.colour;
	if (colour !== undefined && border.width > 0) {
		const css = `${border.width}px ${lineStyle(border)} ${cssColour(colour)}`;
		return { width: border.width, css };
	}
	if (gridline === undefined) return { width: 0, css: "none" };
	return { width: 1, css: `1px dashed ${gridline}` };
}

/** How the borders of a cell are drawn, as CSS properties of a box over it: each is centred on the cell's edge, as the next cell shares it. Sides without one show a line in the colour `gridline`, if given. */
export function borderStyle(borders: Borders, gridline?: string): Record<string, string> {
	const [top, right, bottom, left] = [
		borderOf(borders.top, gridline),
		borderOf(borders.right, gridline),
		borderOf(borders.bottom, gridline),
		borderOf(borders.left, gridline),
	];
	const outside = [top, right, bottom, left].map(({ width }) => `${-width / 2}px`);
	return {
		inset: outside.join(" "),
		"border-left": left.css,
		"border-right": right.css,
		"border-top": top.css,
		"border-bottom": bottom.css,
	};
}
