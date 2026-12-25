import { createSignal } from "solid-js";
import { t } from "../text.ts";
import type { OfficePackage } from "./package.ts";
import { type PdfOptions, type WrittenPdf, writePdf } from "./write-pdf.ts";

/** How many of a PDF's pages are drawn. */
interface PdfProgress {
	readonly drawn: number;
	readonly total: number;
}

/** How far the PDF being written is, or null while none is. */
const [pdfProgress, setPdfProgress] = createSignal<PdfProgress | null>(null);

export { pdfProgress };

/** Whether the PDF being written was cancelled. */
let isCancelled = false;

/** Shows how far the PDF is and lets the window answer meanwhile. Rejects once it is cancelled. */
async function showProgress(drawn: number, total: number): Promise<void> {
	setPdfProgress({ drawn, total });
	await new Promise((resolve) => {
		setTimeout(resolve, 0);
	});
	if (isCancelled) throw new Error(t("export-pdf.cancelled"));
}

/** Stops the PDF being written, if any. */
export function cancelPdf(): void {
	isCancelled = true;
}

/** Writes a presentation as a PDF, telling how far it is. Rejects when it is cancelled. */
export async function runPdfJob(pack: OfficePackage, options: PdfOptions): Promise<WrittenPdf> {
	isCancelled = false;
	try {
		return await writePdf(pack, options, showProgress);
	} finally {
		setPdfProgress(null);
	}
}
