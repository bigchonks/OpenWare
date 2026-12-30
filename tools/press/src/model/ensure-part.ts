import { WORD_TYPE } from "./new-document.ts";
import {
	type OfficePackage,
	readPart,
	relatedPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { COMPATIBILITY, WORD_2012 } from "./with-ignorable.ts";
import { element, type XmlElement } from "./xml.ts";

/** The kinds of part that a document has one of at the most and gets as something is added to it. */
export const ADDED_PARTS = [
	...(["settings", "styles", "numbering"] as const),
	...(["footnotes", "endnotes", "comments", "commentsExtended"] as const),
] as const;

type PartKind = (typeof ADDED_PARTS)[number];

/** The path of a part, and the package that has it. */
interface HeldPart {
	readonly pack: OfficePackage;
	readonly path: string;
}

/** Where a part of a kind goes in a document that has none. */
export function addedPath(kind: PartKind): string {
	return `word/${kind}.xml`;
}

/** The root of a part of a kind that holds nothing yet, in the namespace of the document at `main`. */
export function emptyPart(pack: OfficePackage, main: string, kind: PartKind): XmlElement {
	if (kind === "commentsExtended") {
		const names = { "xmlns:w15": WORD_2012, "xmlns:mc": COMPATIBILITY, "mc:Ignorable": "w15" };
		return element("w15:commentsEx", names);
	}
	return element(`w:${kind}`, { "xmlns:w": readPart(pack, main).attributes["xmlns:w"] });
}

/**
 * The path of the part that holds the settings, the styles, the lists, the notes or the comments of the document at
 * `main`, in the package itself or, when that has none, in one with an empty part for them.
 */
export function ensurePart(pack: OfficePackage, main: string, kind: PartKind): HeldPart {
	const known = relatedPart(pack, main, kind);
	if (known !== undefined && pack.parts.has(known)) return { pack, path: known };
	const path = addedPath(kind);
	const held = withPart(pack, path, emptyPart(pack, main, kind));
	const typed = withContentType(held, path, `${WORD_TYPE}.${kind}+xml`);
	return { pack: relateParts(typed, main, kind, path).pack, path };
}
