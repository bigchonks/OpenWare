import { childElements, type XmlElement } from "./xml.ts";

/** The elements that draw pictures and shapes in a run. */
const DRAWN = new Set(["w:pict", "w:drawing", "mc:AlternateContent"]);

/** Whether an element or one in it is named as programs name their watermarks. */
function isNamedWatermark({ attributes, ...holder }: XmlElement): boolean {
	const { id = "", name = "" } = attributes;
	if (/watermark/i.test(id) || /watermark/i.test(name)) return true;
	return childElements({ attributes, ...holder }).some(isNamedWatermark);
}

/** The runs of a header that draw a watermark, which stay when its text is replaced. */
export function watermarkRuns(holder: XmlElement): XmlElement[] {
	return childElements(holder).flatMap((each) => {
		if (each.name !== "w:r") return watermarkRuns(each);
		const drawn = childElements(each).filter(({ name }) => DRAWN.has(name));
		return drawn.some(isNamedWatermark) ? [each] : [];
	});
}
