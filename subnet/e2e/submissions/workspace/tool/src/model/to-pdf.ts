import { degrees, PDFDocument, type PDFPage } from "pdf-lib";
import type { DocumentPage } from "./document.ts";

type Loaded = Map<string, PDFDocument>;

async function loadSource(source: string, files: ReadonlyMap<string, Uint8Array>, loaded: Loaded) {
	const known = loaded.get(source);
	if (known !== undefined) return known;
	const data = files.get(source);
	if (data === undefined) throw new Error(`No file for ${source}`);
	const pdf = await PDFDocument.load(data);
	loaded.set(source, pdf);
	return pdf;
}

async function pageFor(
	output: PDFDocument,
	page: DocumentPage,
	files: ReadonlyMap<string, Uint8Array>,
	loaded: Loaded,
): Promise<PDFPage> {
	if (page.source === "") return output.addPage([page.width, page.height]);
	const [copy] = await output.copyPages(await loadSource(page.source, files, loaded), [page.index]);
	if (copy === undefined) throw new Error(`No page ${page.index + 1} in ${page.source}`);
	return output.addPage(copy);
}

/** A PDF with `pages` in order, each turned by its rotation. */
export async function toPdf(
	pages: readonly DocumentPage[],
	files: ReadonlyMap<string, Uint8Array>,
): Promise<Uint8Array> {
	const output = await PDFDocument.create();
	const loaded: Loaded = new Map();
	for (const page of pages) {
		const added = await pageFor(output, page, files, loaded);
		added.setRotation(degrees((added.getRotation().angle + page.rotation) % 360));
	}
	return output.save({ useObjectStreams: false });
}
