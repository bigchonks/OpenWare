import { colourElement } from "./text-colour.ts";
import type { Theme } from "./theme.ts";
import { element, type XmlElement } from "./xml.ts";

/** How the text of a design looks, as its style has it but for what is given. */
export interface RunLook {
	/** Its size in points. */
	readonly size?: number;
	/** Its colour as text.font-colour takes it. */
	readonly colour?: string;
	readonly bold?: boolean;
	readonly italic?: boolean;
	/** Whether it is in the theme's font for headings. */
	readonly isHeading?: boolean;
}

const HEADING_FONT = element("w:rFonts", {
	"w:asciiTheme": "majorHAnsi",
	"w:eastAsiaTheme": "majorEastAsia",
	"w:hAnsiTheme": "majorHAnsi",
	"w:cstheme": "majorBidi",
});

/** The w:rPr of a design's text, or undefined for text as its style has it. */
export function runLook(
	{ size, colour, bold, italic, isHeading }: RunLook,
	theme: Theme,
): XmlElement | undefined {
	const coloured = colour === undefined ? undefined : colourElement(colour, theme);
	const properties = [
		...(isHeading ? [HEADING_FONT] : []),
		...(bold ? [element("w:b"), element("w:bCs")] : []),
		...(italic ? [element("w:i"), element("w:iCs")] : []),
		...(coloured === undefined ? [] : [coloured]),
		...(size === undefined
			? []
			: [element("w:sz", { "w:val": size * 2 }), element("w:szCs", { "w:val": size * 2 })]),
	];
	return properties.length === 0 ? undefined : element("w:rPr", {}, properties);
}
