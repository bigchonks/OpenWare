import { PDFDocument } from "pdf-lib";

export async function countPages(data: ArrayBuffer): Promise<number> {
	const document = await PDFDocument.load(new Uint8Array(data));
	return document.getPageCount();
}
