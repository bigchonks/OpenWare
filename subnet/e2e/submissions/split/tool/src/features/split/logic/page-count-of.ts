import { PDFDocument } from "pdf-lib";

export async function pageCountOf(data: ArrayBuffer): Promise<number | null> {
	try {
		return (await PDFDocument.load(new Uint8Array(data))).getPageCount();
	} catch {
		return null;
	}
}
