import type { PressParagraph } from "@openware/tool-sdk/headless";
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

/** The property that aligns a paragraph. */
export function alignmentProperty(align: Alignment): XmlElement {
	return element("w:jc", { "w:val": WRITTEN[align] });
}
