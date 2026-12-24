import { datePicture, timePicture, writeDate } from "./date-pictures.ts";
import { withResults } from "./field-results.ts";
import type { DocumentField } from "./fields.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import type { ParagraphBlock } from "./stories.ts";
import { USUAL_LANGUAGE } from "./text-look.ts";

/** A DATE or TIME with no switches but a picture and the one that keeps its formatting. */
const CLOCK_CODE = /^(DATE|TIME)(?:\s+\\@\s*(?:"([^"]*)"|(\S+)))?(?:\s+\\\*\s*MERGEFORMAT)?$/i;

export type ClockField = "DATE" | "TIME";

/** The language that the text at an offset of a paragraph is in. */
export function languageAt(
	{ looks }: OpenDocument,
	paragraph: ParagraphBlock,
	offset: number,
): string {
	const { pieces, mark } = looks.paragraph(paragraph);
	const at = pieces.find(({ start, text }) => start + text.length >= offset);
	return (at?.look ?? mark).proofing ?? USUAL_LANGUAGE;
}

function shortPicture(kind: ClockField, language: string): string {
	return kind === "DATE" ? datePicture(language) : timePicture(language);
}

/** The code of a field in the short format of a language, and what it reads at a time. */
export function clockField(kind: ClockField, now: Date, language: string) {
	const picture = shortPicture(kind, language);
	return { code: `${kind} \\@ "${picture}"`, text: writeDate(picture, now, language) };
}

function clockText(document: OpenDocument, field: DocumentField, now: Date): string | undefined {
	const [, name, quoted, bare] = CLOCK_CODE.exec(field.code) ?? [];
	if (name === undefined) return undefined;
	const language = languageAt(document, field.paragraph, field.start + 1);
	const kind = name.toUpperCase() === "DATE" ? "DATE" : "TIME";
	return writeDate(quoted ?? bare ?? shortPicture(kind, language), now, language);
}

/** The document's package with its DATE and TIME fields reading the time given. */
export function withClock(document: OpenDocument, now: Date): OfficePackage {
	return withResults(document, (field) => clockText(document, field, now));
}
