import { PDFDocument } from "pdf-lib";
import { type DocumentPage, newKey } from "./document.ts";

/** The pages of the PDF in `data`, named after `file` and coming from `source`. Throws when the
 * data is not a readable PDF. */
export async function readPdf(
	file: string,
	source: string,
	data: Uint8Array,
): Promise<DocumentPage[]> {
	const pdf = await PDFDocument.load(data);
	return pdf.getPages().map((page, index) => {
		const { width, height } = page.getSize();
		const turned = page.getRotation().angle % 180 !== 0;
		return {
			key: newKey("page"),
			label: `${file} page ${index + 1}`,
			source,
			index,
			width: turned ? height : width,
			height: turned ? width : height,
			rotation: 0,
		};
	});
}
