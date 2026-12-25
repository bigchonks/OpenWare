import { currentDocument, type DocumentFormat } from "./document.ts";
import { contentTypeOf, type OfficePackage, withContentType, writePackage } from "./package.ts";
import { settledPackage } from "./settled-package.ts";

/** The types a document is saved as, each with its main part's content type. */
const MAIN_TYPES: Readonly<Record<DocumentFormat, string>> = {
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
	dotx: "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml",
};

/** A document as a file of its type holds it. */
export interface WrittenDocument {
	readonly pack: OfficePackage;
	readonly bytes: Uint8Array;
}

/** Writes the open document as a type of file. The document stays as it is, saved or not. */
export function writeDocument(format: DocumentFormat): WrittenDocument {
	const { main } = currentDocument();
	const settled = settledPackage();
	const type = MAIN_TYPES[format];
	const isTyped = contentTypeOf(settled, main) === type;
	const pack = isTyped ? settled : withContentType(settled, main, type);
	return { pack, bytes: writePackage(pack) };
}
