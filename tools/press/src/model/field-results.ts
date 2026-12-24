import { changeParagraphs } from "./change-paragraphs.ts";
import { type DocumentField, fieldResult, fieldsIn } from "./fields.ts";
import { type Piece, readInline } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import type { Story } from "./stories.ts";
import { element } from "./xml.ts";

/** What makes the pieces of a field's result read another text, in the formatting of the first. */
export function resultChanges(story: Story, pieces: readonly Piece[], text: string) {
	return pieces.map(({ element: written }, at) => {
		const own = element("w:t", { "xml:space": "preserve" }, [text]);
		return [{ element: written, story }, () => (at === 0 ? [own] : [])] as const;
	});
}

/** The pieces of the result of a field that is in one paragraph. */
function resultPieces({ paragraph, start, to, end }: DocumentField): Piece[] {
	if (paragraph !== to) return [];
	return readInline(paragraph.element).pieces.filter(
		(piece) => piece.start >= start && piece.start + piece.text.length <= end,
	);
}

/** The document's package with the results that `read` tells for some of its fields. Locked fields keep theirs. */
export function withResults(
	document: OpenDocument,
	read: (field: DocumentField) => string | undefined,
): OfficePackage {
	const changes = fieldsIn(document).flatMap((field) => {
		const text = field.locked ? undefined : read(field);
		if (text === undefined || text === fieldResult(field)) return [];
		return resultChanges(field.paragraph.story, resultPieces(field), text);
	});
	return changes.length === 0 ? document.pack : changeParagraphs(document, new Map(changes));
}
