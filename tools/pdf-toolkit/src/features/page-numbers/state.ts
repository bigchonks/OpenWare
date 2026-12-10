import { type PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type { Commands } from "../../model/command.ts";
import { addSaveStep } from "../../model/document.ts";
import { numberLabel } from "./logic/number-label.ts";

const fontSize = 10;
const margin = 20;

async function stampNumbers(output: PDFDocument): Promise<void> {
	const font = await output.embedFont(StandardFonts.Helvetica);
	const pdfPages = output.getPages();
	for (const [index, pdfPage] of pdfPages.entries()) {
		const text = numberLabel(index + 1, pdfPages.length);
		const width = font.widthOfTextAtSize(text, fontSize);
		pdfPage.drawText(text, {
			x: (pdfPage.getWidth() - width) / 2,
			y: margin,
			size: fontSize,
			font,
			color: rgb(0.2, 0.2, 0.2),
		});
	}
}

/** Making Save PDF number every page of the document. */
export const commands: Commands = {
	"document.page-numbers": { run: () => addSaveStep("page-numbers", stampNumbers) },
};
