import { bringDrawings } from "./bring-drawings.ts";
import { bringLists } from "./bring-lists.ts";
import { bringMarks } from "./bring-marks.ts";
import { bringNotes, notesMarked } from "./bring-notes.ts";
import { type Brought, bringRelations } from "./bring-relations.ts";
import { StyleBringer } from "./bring-styles.ts";
import { ensurePart } from "./ensure-part.ts";
import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { isInBody } from "./places.ts";
import { rebuilt } from "./rebuilt.ts";
import type { Story } from "./stories.ts";
import { withChildren, type XmlElement } from "./xml.ts";

/** The package with more styles for the document at `main`. */
function withStyles(
	pack: OfficePackage,
	main: string,
	added: readonly XmlElement[],
): OfficePackage {
	if (added.length === 0) return pack;
	const { pack: holder, path } = ensurePart(pack, main, "styles");
	const root = readPart(holder, path);
	return withPart(holder, path, withChildren(root, [...root.children, ...added]));
}

/**
 * Blocks of another document made anew to stand in a text of this one, whose package gets the
 * styles, lists, notes, pictures and links that they use. Only the body and its tables have notes.
 */
export function bringContent(
	document: OpenDocument,
	{ where, part }: Pick<Story, "where" | "part">,
	origin: OpenDocument,
	blocks: readonly XmlElement[],
): Brought {
	const { main } = document;
	const drawn = bringDrawings(document, origin, blocks);
	const notes = isInBody(where) ? notesMarked(origin, drawn) : [];
	const marked = bringMarks(document, [...drawn, ...notes.map(({ element }) => element)]);
	const styles = new StyleBringer(document.pack, main, origin);
	const styled = rebuilt(marked, (each) => styles.named(each));
	const own = styles.added.length;
	const listed = bringLists(document.pack, main, {
		origin,
		styles,
		elements: [...styled, ...styles.added],
	});
	const content = listed.elements.slice(0, blocks.length);
	const comingNotes = notes.flatMap((note, at) => {
		const element = listed.elements[blocks.length + at];
		return element === undefined ? [] : [{ ...note, element }];
	});
	const added = listed.elements.slice(styled.length, styled.length + own);
	const pack = withStyles(listed.pack, main, added);
	const noted = bringNotes({ pack, main }, origin, content, comingNotes);
	return bringRelations(
		{ pack: noted.pack, path: part },
		{ pack: origin.pack, path: origin.main },
		noted.elements,
	);
}
