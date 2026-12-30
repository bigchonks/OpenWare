import { freeId, freeNumberAmong, withInFront } from "./add-object.ts";
import { emptyPlaceholder } from "./empty-placeholder.ts";
import { placeholderOf, shapesOf } from "./placeholder.ts";
import { withoutObjects } from "./remove-objects.ts";
import { type FooterType, withShownFooters } from "./shown-footers.ts";
import { showsNumber } from "./shows-number.ts";
import { textBody, withTextBody } from "./text-body.ts";
import { replaceText, replaceWithField, withoutText } from "./text-edit.ts";
import {
	elementsNamed,
	findChild,
	replaceElement,
	replaceElements,
	type XmlElement,
} from "./xml.ts";

/** What a header, footer, date or number reads: a text as it is typed, or a field made with the a:rPr that it takes. */
export type FooterContent = string | ((format: XmlElement | undefined) => XmlElement);

/** What each of the headers and footers that are set reads, or null for one that does not show. */
export type Footers = ReadonlyMap<FooterType, FooterContent | null>;

/** The number that fields are read with. Any does, as all of the text around them is replaced. */
const ANY_NUMBER = 0;

function placeholdersOf(root: XmlElement, type: FooterType): XmlElement[] {
	return shapesOf(root).filter((shape) => placeholderOf(shape)?.type === type);
}

/** A placeholder with `content` in place of its text, formatted as that was. A text with the number in it stays, as in Page 2. */
function filled(shape: XmlElement, type: FooterType, content: FooterContent): XmlElement {
	if (type === "sldNum" && showsNumber(shape)) return shape;
	const empty = withoutText(textBody(shape), ANY_NUMBER);
	const place = { start: 0, end: 0, slideNumber: ANY_NUMBER };
	const { body } =
		typeof content === "string"
			? replaceText(empty, { ...place, typed: content, keepsTabs: true })
			: replaceWithField(empty, place, content);
	return withTextBody(shape, body);
}

function withFilled(root: XmlElement, type: FooterType, content: FooterContent): XmlElement {
	const shapes = placeholdersOf(root, type);
	return replaceElements(root, new Map(shapes.map((each) => [each, filled(each, type, content)])));
}

/** A slide or notes page with the placeholder of a type that its pattern has, or as it is where that has none. */
function withPlaceholder(root: XmlElement, pattern: XmlElement, type: FooterType): XmlElement {
	const tree = findChild(root, "p:cSld/p:spTree");
	const [place] = placeholdersOf(pattern, type);
	if (tree === undefined || place === undefined) return root;
	const names = elementsNamed(tree, "p:cNvPr").map(({ attributes }) => attributes.name ?? "");
	const added = emptyPlaceholder(place, { id: freeId(tree), number: freeNumberAmong(names) });
	return replaceElement(root, tree, withInFront(tree, [added]));
}

/** A slide or notes page showing the headers and footers that `footers` gives a content, without those that it gives none. They follow the placeholders of `pattern`, its layout or notes master. */
export function withFooters(root: XmlElement, pattern: XmlElement, footers: Footers): XmlElement {
	return [...footers].reduce((current, [type, content]) => {
		const shapes = placeholdersOf(current, type);
		if (content === null) return withoutObjects(current, new Set(shapes));
		const complete = shapes.length > 0 ? current : withPlaceholder(current, pattern, type);
		return withFilled(complete, type, content);
	}, root);
}

/** A layout or master whose headers and footers read what `footers` gives them, and that gives new slides or pages those that show. It keeps the placeholders of the others. */
export function withPatternFooters(root: XmlElement, footers: Footers): XmlElement {
	const shown = new Set<FooterType>();
	let changed = root;
	for (const [type, content] of footers) {
		if (content === null) continue;
		shown.add(type);
		changed = withFilled(changed, type, content);
	}
	return withShownFooters(changed, shown);
}
