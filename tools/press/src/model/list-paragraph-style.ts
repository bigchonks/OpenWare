import type { NeededStyle } from "./ensure-style.ts";
import { element, type XmlElement } from "./xml.ts";

const NAME = "List Paragraph";

function written(id: string, base: string | undefined): XmlElement {
	return element("w:style", { "w:type": "paragraph", "w:styleId": id }, [
		element("w:name", { "w:val": NAME }),
		...(base === undefined ? [] : [element("w:basedOn", { "w:val": base })]),
		element("w:uiPriority", { "w:val": 34 }),
		element("w:qFormat"),
		element("w:pPr", {}, [element("w:ind", { "w:left": 720 }), element("w:contextualSpacing")]),
	]);
}

/** The style that Normal paragraphs get in a list. */
export const LIST_PARAGRAPH: NeededStyle = { name: NAME, type: "paragraph", write: written };
