import { readColour } from "./text-look.ts";
import type { Theme } from "./theme.ts";
import { numberAttribute, type XmlElement } from "./xml.ts";

/** A line at the edge of a cell or a paragraph. */
export interface Border {
	/** Its w:val, such as single or dotted. */
	readonly style: string;
	readonly width: number;
	readonly colour: string;
}

/** The line that an element such as a w:top draws, or null for none. */
export function readBorder(border: XmlElement | undefined, theme: Theme): Border | null {
	const style = border?.attributes["w:val"] ?? "nil";
	if (style === "nil" || style === "none") return null;
	const colour = readColour(border, { value: "color", theme: "themeColor" }, theme);
	const width = Math.max(0.25, numberAttribute(border, "w:sz", 4) / 8);
	return { style, width, colour: colour?.hex ?? "#000000" };
}
