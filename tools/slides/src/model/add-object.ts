import { changeSlide, currentSlide, documentPackage } from "./document.ts";
import type { DrawnObject } from "./objects.ts";
import { readPart, withPart } from "./package.ts";
import {
	childElements,
	findChild,
	numberAttribute,
	replaceElement,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** What a new object is called on its slide: its id there, and its name. */
export interface NewIdentity {
	readonly id: number;
	readonly name: string;
}

/** The numbers that the names of objects, and of those in groups, end in. */
function numbersIn(objects: readonly DrawnObject[]): number[] {
	return objects.flatMap(({ name, children }) => {
		const number = / (\d+)$/.exec(name)?.[1];
		return [...(number === undefined ? [] : [Number(number)]), ...numbersIn(children)];
	});
}

/** The lowest number that no object's name ends in, nor is among `used`. */
export function freeNumber(objects: readonly DrawnObject[], used: Iterable<number> = []): number {
	const taken = new Set([...numbersIn(objects), ...used]);
	let number = 1;
	while (taken.has(number)) number += 1;
	return number;
}

/** The highest id of the objects anywhere inside an element. */
export function highestId(parent: XmlElement): number {
	const own = parent.name === "p:cNvPr" ? numberAttribute(parent, "id", 0) : 0;
	return childElements(parent).reduce((highest, each) => Math.max(highest, highestId(each)), own);
}

/** A shape tree or group holding `added` in front of its other members. */
export function withInFront(container: XmlElement, added: readonly XmlElement[]): XmlElement {
	const children = childElements(container);
	const end = children.filter((each) => each.name !== "p:extLst").length;
	return withChildren(container, children.toSpliced(end, 0, ...added));
}

/** A shape tree or group holding `added` behind its other members. */
export function withBehind(container: XmlElement, added: XmlElement): XmlElement {
	const children = childElements(container);
	const start = children.findIndex(({ name }) => name === "p:grpSpPr") + 1;
	return withChildren(container, children.toSpliced(start, 0, added));
}

/** Puts a new object in front of the others on the current slide, in one change. `make` gives its element, and it is named `kind` and the next free number. Selects it alone, with the cursor in its text when `isEdited`. Gives its name. `from` is the presentation with parts that the object needs added to it. */
export function addObject(
	kind: string,
	make: (identity: NewIdentity) => XmlElement,
	isEdited = false,
	from = documentPackage(),
): string | undefined {
	const [pack, slide] = [from, currentSlide()];
	if (pack === null || slide === undefined) return undefined;
	const root = readPart(pack, slide.path);
	const tree = findChild(root, "p:cSld/p:spTree");
	if (tree === undefined) return undefined;
	const name = `${kind} ${freeNumber(slide.objects)}`;
	const added = make({ id: highestId(tree) + 1, name });
	const changed = replaceElement(root, tree, withInFront(tree, [added]));
	changeSlide(withPart(pack, slide.path, changed), {
		names: new Set([name]),
		text: isEdited ? { start: 0, end: 0 } : null,
	});
	return name;
}
