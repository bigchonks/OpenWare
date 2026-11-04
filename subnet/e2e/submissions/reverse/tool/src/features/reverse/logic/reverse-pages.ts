import { PDFDocument } from "pdf-lib";

/** The document with its pages in reverse order, and how many pages it has. */
export async function reversePages(
	data: ArrayBuffer,
): Promise<{ data: Uint8Array; pages: number }> {
	const original = await PDFDocument.load(new Uint8Array(data));
	const reversed = await PDFDocument.create();
	const order = original.getPageIndices().reverse();
	for (const page of await reversed.copyPages(original, order)) reversed.addPage(page);
	return { data: await reversed.save({ useObjectStreams: false }), pages: order.length };
}
