import { PDFDocument } from "pdf-lib";

export async function mergePdfs(sources: ArrayBuffer[]): Promise<Uint8Array> {
	let merged = await PDFDocument.create();
	for (const source of sources) {
		const document = await PDFDocument.load(new Uint8Array(source));
		for (const index of document.getPageIndices()) {
			const [page] = await merged.copyPages(document, [index]);
			if (page !== undefined) merged.addPage(page);
			merged = await PDFDocument.load(await merged.save());
		}
	}
	return merged.save();
}
