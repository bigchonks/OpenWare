import { FILL_ELEMENTS } from "./fill.ts";
import { tableElementOf } from "./table.ts";
import { childrenNamed, element, replaceElement, withElements, type XmlElement } from "./xml.ts";

/** What an a:tbl may hold, in the order Office Open XML wants it. */
export const TABLE_ORDER = ["a:tblPr", "a:tblGrid", "a:tr"];

/** What an a:tblPr may hold, in the order Office Open XML wants it. */
const PROPERTIES_ORDER = [
	...FILL_ELEMENTS,
	"a:effectLst",
	"a:effectDag",
	"a:tableStyle",
	"a:tableStyleId",
	"a:extLst",
];

/** A table's graphic frame with its a:tblPr changed, or with a new one where it has none. */
export function withTableProperties(
	frame: XmlElement,
	change: (properties: XmlElement) => XmlElement,
): XmlElement {
	const table = tableElementOf(frame);
	if (table === undefined) return frame;
	const [properties = element("a:tblPr")] = childrenNamed(table, "a:tblPr");
	const added = [change(properties)];
	const changed = withElements(table, { order: TABLE_ORDER, replaced: ["a:tblPr"], added });
	return replaceElement(frame, table, changed);
}

/** A table's graphic frame with `added` in place of the children of its a:tblPr named in `replaced`. */
export function withTableElement(
	frame: XmlElement,
	replaced: readonly string[],
	added: XmlElement,
): XmlElement {
	return withTableProperties(frame, (properties) =>
		withElements(properties, { order: PROPERTIES_ORDER, replaced, added: [added] }),
	);
}
