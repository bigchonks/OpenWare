import { freeIds, freeNumber, withInFront } from "./add-object.ts";
import { changeSlide, currentSlide, documentPackage } from "./document.ts";
import { containersOf } from "./object-containers.ts";
import { everyObject } from "./object-selection.ts";
import { chosenShape, type DrawnObject } from "./objects.ts";
import { readPart, withPart } from "./package.ts";
import { identityOf, membersOf, placeholderName, placeholderOf } from "./placeholder.ts";
import { shapeObjectName, shapeWithPreset } from "./shape-gallery.ts";
import {
	findChild,
	replaceElement,
	withAttribute,
	withChildren,
	withoutElements,
	type XmlElement,
} from "./xml.ts";

/** The id and the name of each copy, by the id of the object it is of. */
type Identities = ReadonlyMap<string, { readonly id: string; readonly name: string }>;

/** The ends of a connector that is glued to an object. */
export const GLUED_ENDS: ReadonlySet<string> = new Set(["a:stCxn", "a:endCxn"]);

/** The id of an object on its slide, as the file writes it. */
export function idOf({ source }: DrawnObject): string {
	return findChild(identityOf(source), "p:cNvPr")?.attributes.id ?? "";
}

/** What a new object of the same kind is named before its number. */
function kindName({ name, kind, source, geometry }: DrawnObject): string {
	const placeholder = placeholderOf(source);
	if (placeholder !== null) return placeholderName(placeholder);
	if (kind === "text-box") return shapeObjectName("text-box");
	const isShape = kind === "shape" || kind === "connector";
	const shape = isShape ? shapeWithPreset(geometry.preset) : undefined;
	return shape === undefined ? name.replace(/ \d+$/, "") : shapeObjectName(shape);
}

/** Names copies of `copied`, and of what the groups among them hold, as new objects of the slide with the root element `root`, which holds `objects`. Those `kept` keep their names. */
function newIdentities(
	copied: readonly DrawnObject[],
	objects: readonly DrawnObject[],
	root: XmlElement,
	kept: ReadonlySet<DrawnObject> = new Set(),
): Identities {
	const identities = new Map<string, { id: string; name: string }>();
	const used = new Set<number>();
	const newName = (object: DrawnObject) => {
		const number = freeNumber([...objects, ...kept], used);
		used.add(number);
		return `${kindName(object)} ${number}`;
	};
	const named = everyObject(copied);
	const ids = freeIds(root, named.length);
	for (const [index, object] of named.entries()) {
		const name = kept.has(object) ? object.name : newName(object);
		identities.set(idOf(object), { id: String(ids[index]), name });
	}
	return identities;
}

/** An object's element, or one inside it, with the identities of a copy. */
function withIdentities(source: XmlElement, identities: Identities): XmlElement {
	const children = source.children.map((node) =>
		typeof node === "string" ? node : withIdentities(node, identities),
	);
	const copy = withChildren(source, children);
	const identity = identities.get(source.attributes.id ?? "");
	if (identity === undefined) return copy;
	if (GLUED_ENDS.has(source.name)) return withAttribute(copy, "id", identity.id);
	if (source.name !== "p:cNvPr") return copy;
	return withAttribute(withAttribute(copy, "id", identity.id), "name", identity.name);
}

/** A copy of an object's element. A connector's end stays glued only to an object copied with it. */
function copyOf(source: XmlElement, identities: Identities): XmlElement {
	const isLoose = ({ name, attributes }: XmlElement) =>
		GLUED_ENDS.has(name) && !identities.has(attributes.id ?? "");
	return withIdentities(withoutElements(source, isLoose), identities);
}

/** An object copied from a slide. */
export interface CopiedObject {
	readonly object: DrawnObject;
	/** Its element as it is outside of any group. */
	readonly element: XmlElement;
}

/** The element that holds an object of the slide whose root element is `root`: its own, or the mc:AlternateContent that offers it. */
export function wrapperOf(root: XmlElement, { source }: DrawnObject): XmlElement {
	const members = containersOf(root, currentSlide()?.objects ?? []).flatMap(membersOf);
	return members.find((member) => chosenShape(member) === source) ?? source;
}

/** The elements of copied objects as new ones of the slide with the root element `root`, which holds `objects`, and their names. They keep a name that the slide does not have. */
export function newCopies(
	copied: readonly CopiedObject[],
	objects: readonly DrawnObject[],
	root: XmlElement,
): { elements: XmlElement[]; names: string[] } {
	const originals = copied.map(({ object }) => object);
	const taken = new Set(everyObject(objects).map(({ name }) => name));
	const kept = new Set(everyObject(originals).filter(({ name }) => !taken.has(name)));
	const identities = newIdentities(originals, objects, root, kept);
	return {
		elements: copied.map((each) => copyOf(each.element, identities)),
		names: originals.map((object) => identities.get(idOf(object))?.name ?? object.name),
	};
}

/** Copies objects of the current slide where they are, in front of the others on the slide or in the group that holds them, in one change. The copies are named as new objects, and are what is selected after. */
export function copyObjects(copied: readonly DrawnObject[]): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined || copied.length === 0) return;
	const root = readPart(pack, slide.path);
	const identities = newIdentities(copied, slide.objects, root);
	const sources = new Set(copied.map(({ source }) => source));
	const withCopies = (container: XmlElement): XmlElement => {
		const members = membersOf(container).filter((member) => sources.has(chosenShape(member)));
		if (members.length === 0) return container;
		const copies = members.map((member) => copyOf(member, identities));
		return withInFront(container, copies);
	};
	const changed = containersOf(root, slide.objects).reduce(
		(current, container) => replaceElement(current, container, withCopies(container)),
		root,
	);
	const names = copied.map((object) => identities.get(idOf(object))?.name ?? object.name);
	changeSlide(withPart(pack, slide.path, changed), { names: new Set(names), text: null });
}
