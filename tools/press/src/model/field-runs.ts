import { element, type XmlElement } from "./xml.ts";

/** A run that holds one mark of a field, or its code. */
function fieldRun(content: XmlElement, look: XmlElement | undefined): XmlElement {
	return element("w:r", {}, [...(look === undefined ? [] : [look]), content]);
}

function fieldMark(type: "begin" | "separate" | "end", look: XmlElement | undefined): XmlElement {
	return fieldRun(element("w:fldChar", { "w:fldCharType": type }), look);
}

/** The runs before the result of a field, `look` being the w:rPr of each. */
export function fieldStart(code: string, look?: XmlElement): XmlElement[] {
	const instruction = element("w:instrText", { "xml:space": "preserve" }, [` ${code} `]);
	return [fieldMark("begin", look), fieldRun(instruction, look), fieldMark("separate", look)];
}

/** The run after the result of a field. */
export function fieldEnd(look?: XmlElement): XmlElement {
	return fieldMark("end", look);
}
