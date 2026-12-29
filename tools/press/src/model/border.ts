import { borderThickness } from "./border-parts.ts";
import type { Theme } from "./theme.ts";
import { readColour } from "./written-colour.ts";
import { booleanAttribute, numberAttribute, type XmlElement } from "./xml.ts";

/** A line at the edge of a cell, a paragraph or text. Lengths are points. */
export interface Border {
	/** Its w:val, such as single or dotted. */
	readonly style: string;
	/** The width that it is written with: that of one of the lines it is made of. */
	readonly lineWidth: number;
	/** How wide all its lines are together, with the gaps between them. */
	readonly width: number;
	readonly colour: string;
	/** The name of its theme colour, Automatic for none, or its colour as #RRGGBB. */
	readonly colourName: string;
	/** Whether the box that it is a side of throws a shadow. */
	readonly hasShadow: boolean;
	/** Whether it is a side of a 3-D frame. */
	readonly isFrame: boolean;
	/** Whether its lines go from the inside out, as those of a cell do where the cell after it draws the same border from the outside in. */
	readonly isReversed?: boolean;
}

/** The line that an element such as a w:top draws, or null for none. */
export function readBorder(border: XmlElement | undefined, theme: Theme): Border | null {
	const style = border?.attributes["w:val"] ?? "nil";
	if (style === "nil" || style === "none") return null;
	const colour = readColour(border, { value: "color", theme: "themeColor" }, theme);
	const lineWidth = Math.max(0.25, numberAttribute(border, "w:sz", 4) / 8);
	return {
		style,
		lineWidth,
		width: lineWidth * borderThickness(style),
		colour: colour?.hex ?? "#000000",
		colourName: colour === undefined ? "Automatic" : (colour.theme ?? colour.hex),
		hasShadow: booleanAttribute(border, "w:shadow") ?? false,
		isFrame: booleanAttribute(border, "w:frame") ?? false,
	};
}
