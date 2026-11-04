import { PDFDocument } from "pdf-lib";

export async function countPages(data: ArrayBuffer): Promise<number> {
	const document = await PDFDocument.load(data);
	return document.getPageCount();
}
