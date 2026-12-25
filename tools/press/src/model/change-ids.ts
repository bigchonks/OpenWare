import { type OfficePackage, withPart } from "./package.ts";
import type { XmlElement } from "./xml.ts";

/** The highest id a file can hold. */
const HIGHEST = 2 ** 31 - 1;

/** Whether an element tells of a tracked change, as a comment, which has an author too, does not. */
function isChange({ name, attributes }: XmlElement): boolean {
	return attributes["w:author"] !== undefined && name !== "w:comment";
}

/** Gives the tracked changes of a document ids of their own, the first to have one keeping it. */
class Numbering {
	private readonly taken = new Set<number>();
	private last = 0;

	/** An element with the ids of the changes in it, itself among them, each its own. */
	numbered(parent: XmlElement): XmlElement {
		const attributes = isChange(parent) ? this.withOwnId(parent.attributes) : parent.attributes;
		const children = parent.children.map((child) =>
			typeof child === "string" ? child : this.numbered(child),
		);
		const isSame =
			attributes === parent.attributes &&
			children.every((child, at) => child === parent.children[at]);
		return isSame ? parent : { ...parent, attributes, children };
	}

	private withOwnId(attributes: XmlElement["attributes"]): XmlElement["attributes"] {
		const id = Number.parseInt(attributes["w:id"] ?? "", 10);
		const isOwn = id > 0 && id <= HIGHEST && !this.taken.has(id);
		const own = isOwn ? id : this.next();
		this.taken.add(own);
		return isOwn ? attributes : { ...attributes, "w:id": String(own) };
	}

	private next(): number {
		do this.last += 1;
		while (this.taken.has(this.last));
		return this.last;
	}
}

/** The package with an id of its own on each tracked change, as those made here and split ones have none yet. */
export function withChangeIds(pack: OfficePackage): OfficePackage {
	const numbering = new Numbering();
	let numbered = pack;
	for (const [path, part] of pack.parts) {
		// A part that is still bytes was never changed.
		if (part instanceof Uint8Array) continue;
		const after = numbering.numbered(part);
		if (after !== part) numbered = withPart(numbered, path, after);
	}
	return numbered;
}
