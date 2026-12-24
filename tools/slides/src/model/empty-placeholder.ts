import { placeholderMark, placeholderName, placeholderOf } from "./placeholder.ts";
import { placeholderShape } from "./sheet-xml.ts";
import { element, type XmlElement } from "./xml.ts";

/** An empty placeholder for a slide, which follows the layout's placeholder with the element `place`. Its name ends in `number`. */
export function emptyPlaceholder(
	place: XmlElement,
	{ id, number }: { readonly id: number; readonly number: number },
): XmlElement {
	const [mark, placeholder] = [placeholderMark(place), placeholderOf(place)];
	if (mark === undefined || placeholder === null) {
		throw new Error("The layout's shape is no placeholder");
	}
	const text = [
		element("a:bodyPr"),
		element("a:lstStyle"),
		element("a:p", {}, [element("a:endParaRPr", { lang: "en-US" })]),
	];
	return placeholderShape({ id, number, name: placeholderName(placeholder), mark, text });
}
