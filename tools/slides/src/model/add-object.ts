import { changeSlide, currentSlide, documentPackage } from "./document.ts";
import type { DrawnObject } from "./objects.ts";
import { readPart, withPart } from "./package.ts";
import { randomNumber } from "./random-number.ts";
import {
	childElements,
	elementsNamed,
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

/** The names of objects, and of those in groups. */
function namesIn(objects: readonly DrawnObject[]): string[] {
	return objects.flatMap(({ name, children }) => [name, ...namesIn(children)]);
}

/** The lowest number that none of the names ends in, nor is among `used`. */
export function freeNumberAmong(names: readonly string[], used: Iterable<number> = []): number {
	const numbers = names.map((name) => Number(/ (\d+)$/.exec(name)?.[1]));
	const taken = new Set([...numbers, ...used]);
	let number = 1;
	while (taken.has(number)) number += 1;
	return number;
}

/** The lowest number that no object's name ends in, nor is among `used`. */
export function freeNumber(objects: readonly DrawnObject[], used: Iterable<number> = []): number {
	return freeNumberAmong(namesIn(objects), used);
}

/** An id for a new object, which none of the objects anywhere inside an element has, nor is among `used`. */
export function freeId(parent: XmlElement, used: Iterable<number> = []): number {
	const ids = elementsNamed(parent, "p:cNvPr").map((each) => numberAttribute(each, "id", 0));
	const taken = new Set([...ids, ...used]);
	return randomNumber({ least: 1 }, (number) => taken.has(number));
}

/** Ids for `count` new objects, which none of the objects anywhere inside an element has. */
export function freeIds(parent: XmlElement, count: number): number[] {
	const ids: number[] = [];
	while (ids.length < count) ids.push(freeId(parent, ids));
	return ids;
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
	const added = make({ id: freeId(tree), name });
	const changed = replaceElement(root, tree, withInFront(tree, [added]));
	changeSlide(withPart(pack, slide.path, changed), {
		names: new Set([name]),
		text: isEdited ? { start: 0, end: 0 } : null,
	});
	return name;
}
