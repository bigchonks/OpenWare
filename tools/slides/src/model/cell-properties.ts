import { FILL_ELEMENTS } from "./fill.ts";
import { withCellProperties } from "./text-body.ts";
import { withElements, type XmlElement } from "./xml.ts";

/** What an a:tcPr may hold, in the order Office Open XML wants it. */
const ORDER = [
	"a:lnL",
	"a:lnR",
	"a:lnT",
	"a:lnB",
	"a:lnTlToBr",
	"a:lnBlToTr",
	"a:cell3D",
	...FILL_ELEMENTS,
	"a:headers",
	"a:extLst",
];

/** A table's cell with `added` in place of the children of its a:tcPr named in `replaced`. */
export function withCellElements(
	cell: XmlElement,
	replaced: readonly string[],
	added: readonly XmlElement[],
): XmlElement {
	return withCellProperties(cell, (properties) =>
		withElements(properties, { order: ORDER, replaced, added }),
	);
}

/** A table's cell with a fill, such as an a:solidFill, in place of the one it has or its style gives it. */
export function withCellFill(cell: XmlElement, fill: XmlElement): XmlElement {
	return withCellElements(cell, FILL_ELEMENTS, [fill]);
}
