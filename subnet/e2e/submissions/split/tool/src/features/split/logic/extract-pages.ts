import { PDFDocument } from "pdf-lib";

export async function extractPages(source: ArrayBuffer, indices: number[]): Promise<Uint8Array> {
	const original = await PDFDocument.load(new Uint8Array(source));
	const extracted = await PDFDocument.create();
	const pages = await extracted.copyPages(original, indices);
	for (const page of pages) extracted.addPage(page);
	return extracted.save({ useObjectStreams: false });
}
