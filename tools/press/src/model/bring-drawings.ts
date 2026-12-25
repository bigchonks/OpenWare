import { changeWithin } from "./change-paragraphs.ts";
import { type ElementChange, kindIn, raisedTo, renaming } from "./copy-objects.ts";
import type { Drawing } from "./drawing.ts";
import { newObject, withInside } from "./new-object.ts";
import type { OpenDocument } from "./open-document.ts";
import { emuOf } from "./units.ts";
import { changeInside } from "./with-nodes.ts";
import { childElements, textInside, withChildren, type XmlElement } from "./xml.ts";

/** How far right and down of an object still there its copy floats, in points. */
const STEP = 14.4;

/** A wp:positionH or wp:positionV a step further. One that is aligned stays so. */
function steppedOn(position: XmlElement): XmlElement {
	const children = childElements(position).map((child) => {
		if (child.name !== "wp:posOffset") return child;
		return withChildren(child, [String(Number(textInside(child)) + emuOf(STEP))]);
	});
	return withChildren(position, children);
}

/** The w:drawing of a floating object a step right and down of where it was. */
const shifted: ElementChange = (drawing) =>
	changeInside(drawing, (frame) => {
		if (frame.name !== "wp:anchor") return frame;
		const children = childElements(frame).map((child) =>
			child.name === "wp:positionH" || child.name === "wp:positionV" ? steppedOn(child) : child,
		);
		return withChildren(frame, children);
	});

/** Finds names for objects that come into a document, each its own where that is free. */
class ObjectNamer {
	private count = 0;
	readonly taken: Set<string>;
	private readonly used = new Set<string>();
	private readonly document: OpenDocument;

	constructor(document: OpenDocument, coming: readonly Drawing[]) {
		const own = document.drawings.flatMap(({ drawing }) => withInside(drawing));
		this.document = document;
		this.taken = new Set(own.map(({ name }) => name));
		for (const { name } of coming) if (!this.taken.has(name)) this.used.add(name);
	}

	/** The name, the id and the place in front of the others that an object gets. */
	identityOf({ name }: Drawing): ReturnType<typeof newObject> {
		const isFree = this.used.delete(name);
		let identity = this.next(name);
		if (isFree) identity = { ...identity, name };
		while (!isFree && this.used.has(identity.name)) identity = this.next(name);
		this.taken.add(identity.name);
		return identity;
	}

	private next(name: string): ReturnType<typeof newObject> {
		this.count += 1;
		return newObject(this.document, kindIn(name), this.count);
	}
}

/** Blocks of another document whose objects have names, ids and an order of their own in this one. A copy of an object that is still there floats beside it. */
export function bringDrawings(
	document: OpenDocument,
	origin: OpenDocument,
	blocks: readonly XmlElement[],
): XmlElement[] {
	const coming = origin.drawings.flatMap(({ drawing }) => withInside(drawing));
	const isThere = new Set(
		document.drawings.flatMap(({ drawing }) => withInside(drawing)).map(({ name }) => name),
	);
	const namer = new ObjectNamer(document, coming);
	const changes = origin.drawings.flatMap(({ drawing, element }) => {
		const identities = withInside(drawing).map((each) => ({
			names: each.names,
			...namer.identityOf(each),
		}));
		const raise = raisedTo(identities[0]?.order ?? drawing.order);
		const redraw: ElementChange = (own) => raise(isThere.has(drawing.name) ? shifted(own) : own);
		return [...identities.flatMap(renaming), [element, redraw] as const];
	});
	const all = new Map(changes);
	return blocks.map((block) => changeWithin(block, all));
}
