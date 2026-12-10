import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { PDFDocument, type PDFFont, StandardFonts } from "pdf-lib";
import type { Commands } from "../../model/command.ts";
import { appendDocument, setProblem } from "../../model/document.ts";
import { t } from "../../text.ts";
import { plainText } from "./logic/plain-text.ts";
import { wrapLines } from "./logic/wrap-lines.ts";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 56;
const FONT_SIZE = 12;
const LEADING = 16;
const LINES_PER_PAGE = Math.floor((PAGE_HEIGHT - 2 * MARGIN) / LEADING);

let chooser: HTMLInputElement | undefined;

/** Remembers the file input that Add text file clicks. */
export function setTextChooser(input: HTMLInputElement): void {
	chooser = input;
}

/** Opens the file chooser for the text file to add. */
export function requestText(): void {
	chooser?.click();
}

/** Replaces the characters the standard font cannot draw, keeping line breaks. */
function drawable(font: PDFFont, text: string): string {
	const known = new Set([0x0a, 0x0d, ...font.getCharacterSet()]);
	return Array.from(text, (char) => (known.has(char.codePointAt(0) ?? 0) ? char : "?")).join("");
}

async function textPdf(text: string): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	const width = PAGE_WIDTH - 2 * MARGIN;
	const lines = wrapLines(drawable(font, text.replace(/\t/g, "    ")), (line) => {
		return font.widthOfTextAtSize(line, FONT_SIZE) <= width;
	});
	for (let start = 0; start < lines.length; start += LINES_PER_PAGE) {
		const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
		page.drawText(lines.slice(start, start + LINES_PER_PAGE).join("\n"), {
			x: MARGIN,
			y: PAGE_HEIGHT - MARGIN - FONT_SIZE,
			size: FONT_SIZE,
			lineHeight: LEADING,
			font,
		});
	}
	return pdf.save();
}

/** Adds the text of `file` as pages after the last page, starting a document when none is open.
 * A file that is not plain text is a problem: it adds no page, an alert names it and the promise
 * rejects. */
async function addTextFile(file: HeadlessFile): Promise<void> {
	const text = plainText(file.bytes);
	if (text === null) {
		const message = t("problem.not-text", { name: file.name });
		setProblem(message);
		throw new Error(message);
	}
	await appendDocument(file.name, await textPdf(text));
	setProblem(null);
}

/** Adding the text of a plain text file as pages. */
export const commands: Commands = {
	"file.add-text": { run: ({ file }) => addTextFile(file as HeadlessFile) },
};
