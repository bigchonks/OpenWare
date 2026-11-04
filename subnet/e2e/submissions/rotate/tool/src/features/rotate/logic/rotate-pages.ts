import { degrees, PDFDocument } from "pdf-lib";

/** Turns the pages at `indices` clockwise by `angle` degrees, a multiple of 90. */
export async function rotatePages(
	data: ArrayBuffer,
	indices: number[],
	angle: number,
): Promise<Uint8Array> {
	const document = await PDFDocument.load(new Uint8Array(data));
	const pages = document.getPages();
	for (const index of indices) {
		const page = pages[index];
		if (page === undefined) continue;
		page.setRotation(degrees((((page.getRotation().angle + angle) % 360) + 360) % 360));
	}
	return document.save({ useObjectStreams: false });
}
