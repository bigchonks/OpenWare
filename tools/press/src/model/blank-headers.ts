import { changeSections } from "./edit-sections.ts";
import { ensureBuiltInStyle } from "./ensure-built-in-style.ts";
import { type HeaderPlace, headerPlace, headerStyle, writtenKind } from "./header-place.ts";
import { WORD_TYPE } from "./new-document.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { type OfficePackage, readPart, relateParts, withContentType, withPart } from "./package.ts";
import type { Where } from "./places.ts";
import { element, withChildren, type XmlElement } from "./xml.ts";

/** The first path for a header or footer that the package has no part at. */
function freePath({ pack }: OpenDocument, side: HeaderPlace["side"]): string {
	let number = 1;
	while (pack.parts.has(`word/${side}${number}.xml`)) number += 1;
	return `word/${side}${number}.xml`;
}

/** A header or footer that holds one empty paragraph, with the namespaces of the document's main part. */
function emptyPart(document: OpenDocument, side: HeaderPlace["side"], style: string): XmlElement {
	const { attributes } = readPart(document.pack, document.main);
	const own = element("w:pPr", {}, [element("w:pStyle", { "w:val": style })]);
	const name = side === "header" ? "w:hdr" : "w:ftr";
	return element(name, attributes, [element("w:p", {}, [own])]);
}

/** The document's package with `root` as the header or footer of a place whose section has none of its own, and the path it is at. */
export function withOwnHeader(
	document: OpenDocument,
	{ side, kind, section }: HeaderPlace,
	root: XmlElement,
): { pack: OfficePackage; path: string } {
	const { main, sections } = document;
	const path = freePath(document, side);
	const added = withPart(document.pack, path, root);
	const typed = withContentType(added, path, `${WORD_TYPE}.${side}+xml`);
	const { pack, id } = relateParts(typed, main, side, path);
	const reference = element(`w:${side}Reference`, { "w:type": writtenKind(kind), "r:id": id });
	const own = sections.slice(section - 1, section);
	const changed = changeSections({ ...document, pack }, own, (setup) =>
		withChildren(setup, [reference, ...setup.children]),
	);
	return { pack: changed, path };
}

/** The document with an empty header or footer of a kind in its first section, which those after it are linked to. */
export function withBlankHeader(
	document: OpenDocument,
	{ side, kind }: Pick<HeaderPlace, "side" | "kind">,
): OpenDocument {
	const { pack, id } = ensureBuiltInStyle(document, headerStyle(side));
	const root = emptyPart(document, side, id);
	const added = withOwnHeader({ ...document, pack }, { side, kind, section: 1 }, root);
	return openDocument(added.pack);
}

const known = new WeakMap<OpenDocument, Map<string, OpenDocument>>();

/** The document with the header or footer that a text is in, which a change to that text is made in, where the file has none of it yet. */
export function withHeaderAt(document: OpenDocument, where: Where): OpenDocument {
	const place = headerPlace(where);
	if (place === undefined) return document;
	const { side, kind, section } = place;
	if (document.sections[section - 1]?.shown[side][kind]?.part !== "") return document;
	const added = known.get(document) ?? new Map<string, OpenDocument>();
	known.set(document, added);
	const key = `${side} ${kind}`;
	const read = added.get(key) ?? withBlankHeader(document, place);
	added.set(key, read);
	return read;
}
