import { textRuns } from "./edit-inline.ts";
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

/** The runs of a field that reads `result` until it is updated. */
export function fieldRuns(code: string, result: string, look?: XmlElement): XmlElement[] {
	return [...fieldStart(code, look), ...textRuns(result, look), fieldEnd(look)];
}
