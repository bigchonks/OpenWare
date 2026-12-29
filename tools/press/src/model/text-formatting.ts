import type { TextLook } from "./text-look.ts";
import type { XmlElement } from "./xml.ts";

/** The formatting of a piece of text, for a command to change. */
export interface TextFormatting {
	/** Its own character properties, a w:rPr. */
	readonly own: XmlElement;
	readonly look: TextLook;
	/** How its styles alone make it look. */
	readonly styled: TextLook;
}

/** The own character properties that a command makes of a piece of text's. */
export type FormatChange = (formatting: TextFormatting) => XmlElement;
