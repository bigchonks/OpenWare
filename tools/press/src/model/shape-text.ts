import { changeParagraphs } from "./change-paragraphs.ts";
import { type Drawing, graphicTrail } from "./drawing.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { changeTextBody, type TextBodyChange } from "./text-body.ts";
import { colourElement } from "./text-colour.ts";
import type { Theme } from "./theme.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** A shape or text box, which may be in a group, and what it is anchored with. */
export interface TextShape {
	readonly anchored: AnchoredDrawing;
	readonly drawing: Drawing;
}

/** The element that draws an object, such as the wps:wsp of a shape. */
export function graphicOf({ element: own }: Drawing): XmlElement {
	return own.name === "w:drawing" ? (graphicTrail(own).at(-1) ?? own) : own;
}

/** Whether a shape shows what does not fit in the one before it, and so has no text of its own. */
export function goesOnFromAnother({ drawing }: TextShape): boolean {
	return findChild(graphicOf(drawing), "wps:linkedTxbx") !== undefined;
}

/** The document's package with the elements that draw some objects changed. */
export function changeShapes(
	document: Pick<OpenDocument, "pack">,
	shapes: readonly TextShape[],
	change: (graphic: XmlElement, drawing: Drawing) => XmlElement,
): OfficePackage {
	const changes = shapes.map(({ anchored, drawing }) => {
		const changed = { element: graphicOf(drawing), story: anchored.paragraph.story };
		return [changed, (graphic: XmlElement) => change(graphic, drawing)] as const;
	});
	return changeParagraphs(document, new Map(changes));
}

/** A wps:wsp with its wps:bodyPr, which is the last of its elements, changed, and `added` before that. */
function withBody(
	graphic: XmlElement,
	change: (body: XmlElement) => XmlElement,
	added: readonly XmlElement[] = [],
): XmlElement {
	const body = findChild(graphic, "wps:bodyPr") ?? element("wps:bodyPr");
	const others = childElements(graphic).filter(({ name }) => name !== body.name);
	return withChildren(graphic, [...others, ...added, change(body)]);
}

/** The document's package with how text sits in some shapes changed. */
export function textBodiesChanged(
	document: OpenDocument,
	shapes: readonly TextShape[],
	change: TextBodyChange,
): OfficePackage {
	return changeShapes(document, shapes, (graphic) =>
		withBody(graphic, (body) => changeTextBody(body, change)),
	);
}

/** The first paragraph of a shape: centred, in the colour of paper, which stands out from the fill of new shapes. */
function firstParagraph(theme: Theme): XmlElement {
	const colour = colourElement("Background 1", theme);
	const mark = element("w:rPr", {}, colour === undefined ? [] : [colour]);
	return element("w:p", {}, [element("w:pPr", {}, [element("w:jc", { "w:val": "center" }), mark])]);
}

/** The document's package with an empty paragraph to type in in a shape that has no text yet. */
export function textAdded(document: OpenDocument, shape: TextShape): OfficePackage {
	const content = element("w:txbxContent", {}, [firstParagraph(document.looks.theme)]);
	const box = element("wps:txbx", {}, [content]);
	const centred = (body: XmlElement) =>
		body.attributes.anchor === undefined ? changeTextBody(body, { anchor: "middle" }) : body;
	return changeShapes(document, [shape], (graphic) => withBody(graphic, centred, [box]));
}
