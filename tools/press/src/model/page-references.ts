import { bookmarkNamed } from "./bookmarks.ts";
import { contentsTables } from "./contents.ts";
import { withResults } from "./field-results.ts";
import type { DocumentField } from "./fields.ts";
import type { Layout } from "./layout.ts";
import { lineAt } from "./movement.ts";
import type { OfficePackage } from "./package.ts";

/** The codes of fields that read the number of a bookmark's page as it is, whatever formatting they keep. */
const PLAIN_REFERENCE = /^PAGEREF\s+(\S+)(\s+\\h|\s+\\\*\s*MERGEFORMAT)*$/i;

/** The number that the page a bookmark starts on shows, or undefined where there is none of its name. */
export function pageOfMark(layout: Layout, name: string): string | undefined {
	const mark = bookmarkNamed(layout.document, name);
	const line = mark && lineAt(layout, mark.start);
	return line && layout.numbersOn(line.page).text;
}

/** The document's package with the references to pages outside its tables of contents reading the numbers those pages show. */
export function withPageReferences(layout: Layout): OfficePackage {
	const { document } = layout;
	const listed = new Set(contentsTables(document).flatMap(({ paragraphs }) => paragraphs));
	return withResults(document, ({ code, paragraph }: DocumentField) => {
		const [, mark] = PLAIN_REFERENCE.exec(code) ?? [];
		if (mark === undefined || listed.has(paragraph)) return undefined;
		return pageOfMark(layout, mark);
	});
}
