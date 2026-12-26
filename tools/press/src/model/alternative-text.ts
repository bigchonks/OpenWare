import {
	booleanAttribute,
	childrenNamed,
	element,
	findChild,
	withChildren,
	type XmlElement,
} from "./xml.ts";

const DRAWING = "http://schemas.openxmlformats.org/drawingml/2006/main";
const DECORATIVE = "http://schemas.microsoft.com/office/drawing/2017/decorative";

/** What the extension of an object's names is known by that marks it as decorative. */
const EXTENSION = "{C183D7F6-B498-43B3-948B-1728B52AA6E4}";

const LIST = "a:extLst";
const MARK = "adec:decorative";

/** The description of an object for people who cannot see it, from the element that names it. */
export function alternativeText(names: XmlElement | undefined): string {
	return names?.attributes.descr ?? "";
}

/** The element that names an object, with another description. An empty one is taken off. */
export function withAlternativeText(names: XmlElement, text: string): XmlElement {
	const { descr: _, ...others } = names.attributes;
	return { ...names, attributes: text === "" ? others : { ...others, descr: text } };
}

/** Whether an object only decorates the document, so that nothing is told of it to people who cannot see it. */
export function isDecorative(names: XmlElement | undefined): boolean {
	const extensions = childrenNamed(findChild(names, LIST), "a:ext");
	return extensions.some((each) => booleanAttribute(findChild(each, MARK), "val") === true);
}

function decorativeExtension(): XmlElement {
	const mark = element(MARK, { "xmlns:adec": DECORATIVE, val: 1 });
	return element("a:ext", { uri: EXTENSION }, [mark]);
}

/** The element that names an object, with the mark that it is decorative or without. Its other extensions stay. */
export function withDecorative(names: XmlElement, isOn: boolean): XmlElement {
	const list = findChild(names, LIST) ?? element(LIST, { "xmlns:a": DRAWING });
	const others = childrenNamed(list, "a:ext").filter((each) => findChild(each, MARK) === undefined);
	const extensions = isOn ? [...others, decorativeExtension()] : others;
	const content = names.children.filter((child) => child !== list);
	// The extensions stand after everything else in the element.
	return withChildren(
		names,
		extensions.length === 0 ? content : [...content, withChildren(list, extensions)],
	);
}
