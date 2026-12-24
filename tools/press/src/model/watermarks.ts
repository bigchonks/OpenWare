import { contentOf, readElements } from "./inline.ts";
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
