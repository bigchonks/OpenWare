import { element, type XmlElement } from "./xml.ts";

/** The texts of the preview: that in the style, and those of the paragraphs round it. */
interface SampleTexts {
	readonly before: string;
	readonly own: string;
	readonly after: string;
}

function run(text: string, formatting: readonly XmlElement[]): XmlElement {
	return element("w:r", {}, [
		element("w:rPr", {}, formatting),
		element("w:t", { "xml:space": "preserve" }, [text]),
	]);
}

/** A paragraph beside the one in the style, small and grey. */
function besideBlock(text: string): XmlElement {
	const spacing = element("w:spacing", {
		...{ "w:before": 0, "w:after": 0, "w:line": 240, "w:lineRule": "auto" },
	});
	const formatting = [element("w:color", { "w:val": "808080" }), element("w:sz", { "w:val": 14 })];
	return element("w:p", {}, [element("w:pPr", {}, [spacing]), run(text, formatting)]);
}

/** The paragraphs that show a style on one page, even one that starts a new page. */
export function sampleBlocks(
	{ id, isOfText }: { readonly id: string; readonly isOfText: boolean },
	{ before, own, after }: SampleTexts,
): XmlElement[] {
	const inStyle = isOfText ? [] : [element("w:pStyle", { "w:val": id })];
	const here = element("w:pageBreakBefore", { "w:val": 0 });
	const textStyle = isOfText ? [element("w:rStyle", { "w:val": id })] : [];
	return [
		besideBlock(before),
		element("w:p", {}, [element("w:pPr", {}, [...inStyle, here]), run(own, textStyle)]),
		besideBlock(after),
	];
}
