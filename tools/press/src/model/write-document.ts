import { currentDocument, type DocumentFormat } from "./document.ts";
import { documentInfo } from "./document-info.ts";
import { headerAround } from "./edited-header.ts";
import { withResults } from "./field-results.ts";
import { markdownOf } from "./markdown.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { contentTypeOf, type OfficePackage, withContentType, writePackage } from "./package.ts";
import { plainTextOf } from "./plain-text.ts";
import { settledPackage } from "./settled-package.ts";
import { withStatistics } from "./statistics.ts";

/** The types of package a document is saved as, each with its main part's content type. */
const MAIN_TYPES = {
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
	dotx: "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml",
} as const;

/** The types of text file a document is saved as, each with what writes its text. */
const TEXT_WRITERS = {
	txt: plainTextOf,
	md: (document: OpenDocument) => {
		const text = markdownOf(document);
		return text === "" ? "" : `${text}\n`;
	},
} as const;

/** A document as a file of its type holds it. */
export interface WrittenDocument {
	readonly pack: OfficePackage;
	readonly bytes: Uint8Array;
}

/** A package whose headers tell the name of the file it is written to. */
function withFileName(pack: OfficePackage, file: string): OfficePackage {
	const document = openDocument(pack);
	return withResults(document, ({ code, paragraph }) =>
		headerAround(document, paragraph.story.where) === undefined
			? undefined
			: documentInfo(pack, code, file),
	);
}

/** Writes the open document as a type of file named `file`. The document stays as it is, saved or not. */
export function writeDocument(format: DocumentFormat, file: string): WrittenDocument {
	const document = currentDocument();
	const { main } = document;
	const settled = withFileName(settledPackage(), file);
	if (format === "txt" || format === "md") {
		const text = TEXT_WRITERS[format](document);
		return { pack: settled, bytes: new TextEncoder().encode(text) };
	}
	const type = MAIN_TYPES[format];
	const isTyped = contentTypeOf(settled, main) === type;
	const typed = isTyped ? settled : withContentType(settled, main, type);
	const pack = withStatistics(typed);
	return { pack, bytes: writePackage(pack) };
}
