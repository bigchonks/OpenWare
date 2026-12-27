import { withoutProperties, withProperty } from "./properties.ts";
import type { TextDirection } from "./text-body.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** What w:textDirection calls each way that text is turned. */
const WRITTEN = { "rotate-90": "tbRl", "rotate-270": "btLr" } as const;

/** What files made by other programs may call them too. */
const READ: Readonly<Record<string, TextDirection>> = {
	tbRl: "rotate-90",
	tbRlV: "rotate-90",
	rl: "rotate-90",
	rlV: "rotate-90",
	btLr: "rotate-270",
	lr: "rotate-270",
};

/** How the text of a cell, a w:tc, is turned. */
export function readCellDirection(cell: XmlElement): TextDirection {
	const written = findChild(cell, "w:tcPr/w:textDirection")?.attributes["w:val"] ?? "";
	return READ[written] ?? "horizontal";
}

/** The settings of a cell, a w:tcPr, with its text turned another way. */
export function withCellDirection(own: XmlElement, direction: TextDirection): XmlElement {
	if (direction === "horizontal") return withoutProperties(own, "w:textDirection");
	return withProperty(own, element("w:textDirection", { "w:val": WRITTEN[direction] }));
}
