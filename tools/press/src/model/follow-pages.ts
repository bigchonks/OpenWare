import { carrySelection } from "./carry-selection.ts";
import { currentDocument, refreshPackage, selection } from "./document.ts";
import { headerAround } from "./edited-header.ts";
import { withResults } from "./field-results.ts";
import type { DocumentField } from "./fields.ts";
import type { Layout } from "./layout.ts";
import { lineAt } from "./movement.ts";
import { openDocument } from "./open-document.ts";
import { plainPageText } from "./page-fields.ts";
import { currentLayout } from "./state.ts";

/** What a field that tells of pages reads where it stands. Those in headers read differently on each page, which draws them so. */
function pageText(layout: Layout, { code, paragraph, start }: DocumentField): string | undefined {
	const { where } = paragraph.story;
	if (headerAround(layout.document, where) !== undefined) return undefined;
	const line = lineAt(layout, { in: where, paragraph: paragraph.number, offset: start });
	return line && plainPageText(code, layout.numbersOn(line.page));
}

/** Has the page numbers in the text read the pages they are on now. Tells whether any changed, which may move the text. */
export function followPages(): boolean {
	const document = currentDocument();
	const layout = currentLayout();
	const pack = withResults(document, (field) => pageText(layout, field));
	if (pack === document.pack) return false;
	refreshPackage(pack, carrySelection(document, openDocument(pack), selection()));
	return true;
}
