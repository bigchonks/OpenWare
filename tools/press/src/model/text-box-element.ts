import { element, type XmlElement } from "./xml.ts";

/** The wps:wsp of a text box, given its wps:spPr, the paragraphs it holds and its wps:bodyPr. */
export function textBoxElement(box: {
	readonly geometry: XmlElement;
	readonly paragraphs: readonly XmlElement[];
	readonly body: XmlElement;
}): XmlElement {
	return element("wps:wsp", {}, [
		element("wps:cNvSpPr", { txBox: 1 }),
		box.geometry,
		element("wps:txbx", {}, [element("w:txbxContent", {}, box.paragraphs)]),
		box.body,
	]);
}
