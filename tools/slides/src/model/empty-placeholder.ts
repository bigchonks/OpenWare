import { placeholderMark, placeholderName, placeholderOf } from "./placeholder.ts";
import { placeholderShape } from "./sheet-xml.ts";
import { isFooterType } from "./shown-footers.ts";
import { withCurrentDates } from "./text-field.ts";
import { childrenNamed, element, findChild, type XmlElement } from "./xml.ts";

/** The paragraphs that a slide's placeholder starts with: what the layout's holds of a date, footer or number, or an empty one. */
function firstParagraphs(place: XmlElement, type: string): readonly XmlElement[] {
	if (isFooterType(type))
		return childrenNamed(findChild(withCurrentDates(place), "p:txBody"), "a:p");
	return [element("a:p", {}, [element("a:endParaRPr", { lang: "en-US" })])];
}

/** A new placeholder for a slide or notes page, which follows the layout's or master's placeholder with the element `place`. It is empty unless it is a date, header, footer or number. Its name ends in `number`. */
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
		...firstParagraphs(place, placeholder.type),
	];
	return placeholderShape({ id, number, name: placeholderName(placeholder), mark, text });
}
