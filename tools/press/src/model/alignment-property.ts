import type { PressParagraph } from "@openware/tool-sdk/headless";
import { type Direction, turnedAlignment } from "./paragraph-direction.ts";
import { element, type XmlElement } from "./xml.ts";

/** How the lines of a paragraph stand between its indents. */
export type Alignment = PressParagraph["align"];

/** What w:jc calls each alignment. */
const WRITTEN: Readonly<Record<Alignment, string>> = {
	left: "left",
	centre: "center",
	right: "right",
	justified: "both",
	distributed: "distribute",
};

/** The property that aligns a paragraph that runs in a direction. */
export function alignmentProperty(
	align: Alignment,
	direction: Direction = "left-to-right",
): XmlElement {
	return element("w:jc", { "w:val": WRITTEN[turnedAlignment(align, direction)] });
}
