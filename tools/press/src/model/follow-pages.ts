import { carrySelection } from "./carry-selection.ts";
import { currentDocument, documentName, refreshPackage, selection } from "./document.ts";
import { documentInfo } from "./document-info.ts";
import { headerAround } from "./edited-header.ts";
import { withResults } from "./field-results.ts";
import type { DocumentField } from "./fields.ts";
import type { Layout } from "./layout.ts";
import { lineAt } from "./movement.ts";
import { openDocument } from "./open-document.ts";
import { plainPageText } from "./page-fields.ts";
import { currentLayout } from "./state.ts";

/** What a field that tells of pages reads where it stands, or in a header one that tells of the document. Page numbers in headers read differently on each page, which draws them so. */
function followedText(layout: Layout, field: DocumentField): string | undefined {
	const { code, paragraph, start } = field;
	const { where } = paragraph.story;
	if (headerAround(layout.document, where) !== undefined) {
		return documentInfo(layout.document.pack, code, documentName());
	}
	const line = lineAt(layout, { in: where, paragraph: paragraph.number, offset: start });
	return line && plainPageText(code, layout.numbersOn(line.page));
}

/** Has the page numbers in the text read the pages they are on now, and the headers what the document is called. Tells whether any changed, which may move the text. */
export function followPages(): boolean {
	const document = currentDocument();
	const layout = currentLayout();
	const pack = withResults(document, (field) => followedText(layout, field));
	if (pack === document.pack) return false;
	refreshPackage(pack, carrySelection(document, openDocument(pack), selection()));
	return true;
}
