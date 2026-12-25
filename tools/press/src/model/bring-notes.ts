import { type Brought, bringRelations } from "./bring-relations.ts";
import { ensureNotes } from "./edit-notes.ts";
import { freeListId } from "./new-list.ts";
import type { NoteKind } from "./note-place.ts";
import type { OpenDocument } from "./open-document.ts";
import { findPart, type OfficePackage, readPart, relatedPart, withPart } from "./package.ts";
import { rebuilt } from "./rebuilt.ts";
import { childElements, childrenNamed, withChildren, type XmlElement } from "./xml.ts";

/** What marks a note of each kind in the text. */
const REFERENCES: Readonly<Record<string, NoteKind>> = {
	"w:footnoteReference": "footnote",
	"w:endnoteReference": "endnote",
};

/** A note of another document that the text which comes from there marks. */
export interface ComingNote {
	readonly kind: NoteKind;
	readonly id: string;
	/** Its w:footnote or w:endnote. */
	readonly element: XmlElement;
}

function referencesIn(elements: readonly XmlElement[]): XmlElement[] {
	return elements.flatMap((each) =>
		each.name in REFERENCES ? [each] : referencesIn(childElements(each)),
	);
}

/** The notes that some elements of a document mark, in the order of their marks. */
export function notesMarked(
	{ pack, main }: OpenDocument,
	elements: readonly XmlElement[],
): ComingNote[] {
	return referencesIn(elements).flatMap(({ name, attributes }) => {
		const kind = REFERENCES[name] ?? "footnote";
		const id = attributes["w:id"] ?? "";
		const part = relatedPart(pack, main, `${kind}s`);
		const notes = childrenNamed(part === undefined ? part : findPart(pack, part), `w:${kind}`);
		const element = notes.find((note) => note.attributes["w:id"] === id);
		return element === undefined ? [] : [{ kind, id, element }];
	});
}

/** The package with a note that comes from another document, and the note's id. */
function addNote(
	{ pack: before, main }: Pick<OpenDocument, "pack" | "main">,
	origin: OpenDocument,
	{ kind, element }: ComingNote,
): { readonly pack: OfficePackage; readonly id: string } {
	const { pack: holder, path } = ensureNotes({ pack: before, main }, kind);
	const other = relatedPart(origin.pack, origin.main, `${kind}s`) ?? "";
	const { pack, elements } = bringRelations(
		{ pack: holder, path },
		{ pack: origin.pack, path: other },
		[element],
	);
	const root = readPart(pack, path);
	const id = String(freeListId(root, { name: `w:${kind}`, attribute: "w:id", from: 1 }));
	const added = elements.map((note) => ({
		...note,
		attributes: { ...note.attributes, "w:id": id },
	}));
	return { pack: withPart(pack, path, withChildren(root, [...root.children, ...added])), id };
}

/** Elements that mark notes of their own in this document, which gets those. A mark without a note goes. */
export function bringNotes(
	document: Pick<OpenDocument, "pack" | "main">,
	origin: OpenDocument,
	elements: readonly XmlElement[],
	notes: readonly ComingNote[],
): Brought {
	let { pack } = document;
	const ids = new Map<string, string>();
	for (const note of notes) {
		const added = addNote({ ...document, pack }, origin, note);
		pack = added.pack;
		ids.set(`${note.kind} ${note.id}`, added.id);
	}
	const marked = rebuilt(elements, (each) => {
		const kind = REFERENCES[each.name];
		if (kind === undefined) return each;
		const id = ids.get(`${kind} ${each.attributes["w:id"]}`);
		return id === undefined ? [] : { ...each, attributes: { ...each.attributes, "w:id": id } };
	});
	return { pack, elements: marked };
}
