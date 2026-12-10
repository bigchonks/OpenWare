import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { PDFDocument, type PDFEmbeddedPage, type PDFPage } from "pdf-lib";
import { createSignal } from "solid-js";
import type { Commands } from "../../model/command.ts";
import { buildPdf, documentName } from "../../model/document.ts";
import { type Cell, type PagesPerSheet, sheetLayout } from "./logic/sheet-layout.ts";

/** The pages per sheet the dialog offers. */
export const sheetChoices: readonly PagesPerSheet[] = [2, 4];

/** Draws `embedded` centred in `cell`, as large as fits without distortion. */
function drawInCell(sheet: PDFPage, embedded: PDFEmbeddedPage, cell: Cell): void {
	const scale = Math.min(cell.width / embedded.width, cell.height / embedded.height);
	const width = embedded.width * scale;
	const height = embedded.height * scale;
	sheet.drawPage(embedded, {
		x: cell.x + (cell.width - width) / 2,
		y: cell.y + (cell.height - height) / 2,
		width,
		height,
	});
}

/** Builds a PDF with `perSheet` pages of the document on each sheet. */
async function combinePages(perSheet: PagesPerSheet): Promise<Uint8Array> {
	const source = await PDFDocument.load(await buildPdf());
	const output = await PDFDocument.create();
	const embedded = await output.embedPages(source.getPages());
	const first = embedded[0];
	if (first === undefined) return output.save();
	const { size, cells } = sheetLayout(perSheet, first.width, first.height);
	for (let start = 0; start < embedded.length; start += perSheet) {
		const sheet = output.addPage(size);
		for (const [index, page] of embedded.slice(start, start + perSheet).entries()) {
			const cell = cells[index];
			if (cell !== undefined) drawInCell(sheet, page, cell);
		}
	}
	return output.save();
}

/** A PDF of the document with `perSheet` pages on each sheet; the document stays as it is. */
async function pagesPerSheet(perSheet: PagesPerSheet): Promise<HeadlessFile> {
	const name = documentName() ?? "document.pdf";
	const bytes = await combinePages(perSheet);
	return { name: `${name.replace(/\.pdf$/i, "")}-${perSheet}-up.pdf`, bytes };
}

/** Saving the document with several pages on each sheet, by the number of pages per sheet. */
export const commands: Commands = {
	"file.save-per-sheet": {
		run({ pages }) {
			const perSheet = sheetChoices.find((choice) => choice === Number(pages));
			if (perSheet === undefined)
				throw new Error(`${String(pages)} is not a Pages per sheet option.`);
			return pagesPerSheet(perSheet);
		},
		disabled: () => documentName() === null,
	},
};

const [dialog, setDialog] = createSignal<HTMLDialogElement>();

export { dialog, setDialog };

/** Opens the Pages per sheet dialog. */
export function openPagesPerSheetDialog(): void {
	dialog()?.showModal();
}
