import { changeSlide, currentPosition, currentSlide, documentPackage } from "./document.ts";
import { editedObject, editedText } from "./object-selection.ts";
import { readPart, withPart } from "./package.ts";
import { replaceText } from "./text-edit.ts";
import { childElements, element, findChild, replaceElement, type XmlElement } from "./xml.ts";

/** The elements that come after p:txBody in p:sp. */
const AFTER_TEXT: ReadonlySet<string> = new Set(["p:extLst"]);

/** A shape with `body` as its text, in place of the text it has, if any. */
function withText(shape: XmlElement, body: XmlElement): XmlElement {
	const others = childElements(shape).filter((each) => each.name !== "p:txBody");
	const place = others.filter((each) => !AFTER_TEXT.has(each.name)).length;
	return { ...shape, children: others.toSpliced(place, 0, body) };
}

/** Types over the selected text, or at the text cursor, which goes after what was typed. Does nothing while no text is edited. */
export function typeText(typed: string): void {
	const [pack, slide, object, range] = [
		documentPackage(),
		currentSlide(),
		editedObject(),
		editedText(),
	];
	if (pack === null || slide === undefined || object === undefined || range === null) return;
	if (typed === "" && range.start === range.end) return;
	const shape = object.source;
	const empty = element("p:txBody", {}, [element("a:bodyPr"), element("a:lstStyle")]);
	const { body, cursor } = replaceText(findChild(shape, "p:txBody") ?? empty, {
		...range,
		typed,
		slideNumber: currentPosition() ?? 0,
	});
	const root = replaceElement(readPart(pack, slide.path), shape, withText(shape, body));
	const text = { start: cursor, end: cursor };
	changeSlide(withPart(pack, slide.path, root), { names: new Set([object.name]), text });
}
