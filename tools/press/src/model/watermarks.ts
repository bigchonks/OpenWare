import { contentOf, readElements } from "./inline.ts";
import { childElements, findChild, withChildren, type XmlElement, type XmlNode } from "./xml.ts";

/** The elements that draw pictures and shapes in a run. */
const DRAWN = new Set(["w:pict", "w:drawing", "mc:AlternateContent"]);

/** Whether an element or one in it is named as programs name their watermarks. */
function isNamedWatermark({ attributes, ...holder }: XmlElement): boolean {
	const { id = "", name = "" } = attributes;
	if (/watermark/i.test(id) || /watermark/i.test(name)) return true;
	return childElements({ attributes, ...holder }).some(isNamedWatermark);
}

/** Whether an element of a run draws a watermark. */
function drawsWatermark(drawn: XmlElement): boolean {
	return DRAWN.has(drawn.name) && isNamedWatermark(drawn);
}

/** The runs of a header that draw a watermark, which stay when its text is replaced. */
export function watermarkRuns(holder: XmlElement): XmlElement[] {
	return childElements(holder).flatMap((each) => {
		if (each.name !== "w:r") return watermarkRuns(each);
		return childElements(each).some(drawsWatermark) ? [each] : [];
	});
}

/** Whether an element holds nothing more once what it drew is gone: a run with its formatting alone, or an empty content control. */
function isLeftEmpty(holder: XmlElement): boolean {
	if (holder.name === "w:r") return childElements(holder).every(({ name }) => name === "w:rPr");
	return holder.name === "w:sdt" && findChild(holder, "w:sdtContent")?.children.length === 0;
}

/** A header, or an element in one, without the watermarks in it and what held nothing else. It is the same one where it has none. */
export function withoutWatermarks(holder: XmlElement): XmlElement {
	const children = holder.children.flatMap((child): XmlNode[] => {
		if (typeof child === "string") return [child];
		if (holder.name === "w:r" && drawsWatermark(child)) return [];
		const rest = withoutWatermarks(child);
		return rest !== child && isLeftEmpty(rest) ? [] : [rest];
	});
	const isSame =
		children.length === holder.children.length &&
		children.every((child, at) => child === holder.children[at]);
	return isSame ? holder : withChildren(holder, children);
}

/** Whether an element draws something or holds one that does. */
function draws(holder: XmlElement): boolean {
	return DRAWN.has(holder.name) || childElements(holder).some(draws);
}

/** Whether an element is a paragraph that holds nothing but, at most, a watermark. */
export function isBareParagraph(holder: XmlElement): boolean {
	if (holder.name !== "w:p") return false;
	const watermarks = watermarkRuns(holder);
	const rest = contentOf(holder).filter((each) => !watermarks.includes(each));
	return readElements(rest).text === "" && !rest.some(draws);
}
