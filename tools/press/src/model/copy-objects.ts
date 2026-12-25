import { changeWithin } from "./change-paragraphs.ts";
import type { Drawing } from "./drawing.ts";
import { liftedRun } from "./lifted-run.ts";
import { newObject, withInside } from "./new-object.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import { changeInside } from "./with-nodes.ts";
import type { XmlElement } from "./xml.ts";

/** A copy of an object, in a run of its own. */
export interface ObjectCopy {
	readonly source: AnchoredDrawing;
	readonly name: string;
	readonly run: XmlElement;
}

export type ElementChange = (own: XmlElement) => XmlElement;

function withAttributes(own: XmlElement, attributes: Readonly<Record<string, string>>): XmlElement {
	return { ...own, attributes: { ...own.attributes, ...attributes } };
}

/** What an object is called before its number. */
export function kindIn(name: string): string {
	return name.replace(/ \d+$/, "");
}

/** The change that names a copy, by the element that names it. A drawing without one has none. */
export function renaming({
	names,
	name,
	id,
}: Pick<Drawing, "names" | "name"> & { readonly id: number }): (readonly [
	XmlElement,
	ElementChange,
])[] {
	if (names === undefined) return [];
	return [[names, (own) => withAttributes(own, { name, id: String(id) })]];
}

/** Gives the w:drawing of a floating object its place among the others, the larger ones in front. One in line has no such place. */
export function raisedTo(order: number): ElementChange {
	return (drawing) =>
		changeInside(drawing, (frame) =>
			frame.name === "wp:anchor" ? withAttributes(frame, { relativeHeight: String(order) }) : frame,
		);
}

/**
 * Copies of objects, named with the next free numbers and each in front of all before it.
 * `changes` are made to the elements that draw them.
 */
export function copyObjects(
	document: OpenDocument,
	objects: readonly AnchoredDrawing[],
	changes: ReadonlyMap<XmlElement, ElementChange> = new Map(),
): ObjectCopy[] {
	let count = 0;
	const identityOf = ({ names, name }: Drawing) => {
		count += 1;
		return { names, ...newObject(document, kindIn(name), count) };
	};
	const copyOf = (source: AnchoredDrawing): ObjectCopy | undefined => {
		const { drawing, element, paragraph } = source;
		const run = liftedRun(paragraph.element, element);
		if (run === undefined) return undefined;
		const identities = withInside(drawing).map(identityOf);
		const renamed = identities.flatMap(renaming);
		const [own] = identities;
		const raise = raisedTo(own?.order ?? drawing.order);
		const redraw: ElementChange = (drawn) => raise(changes.get(element)?.(drawn) ?? drawn);
		const copied = changeWithin(run, new Map([...renamed, [element, redraw]]));
		return { source, name: own?.name ?? drawing.name, run: copied };
	};
	return objects.flatMap((each) => copyOf(each) ?? []);
}
