import { createSignal } from "solid-js";
import { Cancelled } from "./command.ts";
import { type MadePdf, makePdf } from "./make-pdf.ts";
import type { PdfSettings } from "./pdf-settings.ts";

/** How many pages of the PDF that is made are drawn, or null while none is made. */
const [pdfProgress, setPdfProgress] = createSignal<{ done: number; count: number } | null>(null);
let isCancelled = false;

export { pdfProgress };

/** Makes a PDF of the document, which can be cancelled meanwhile. */
export async function runPdfJob(settings: PdfSettings): Promise<MadePdf> {
	isCancelled = false;
	setPdfProgress({ done: 0, count: 1 });
	try {
		const made = await makePdf(settings, (done, count) => {
			if (isCancelled) throw new Cancelled();
			setPdfProgress({ done, count });
		});
		if (isCancelled) throw new Cancelled();
		return made;
	} finally {
		setPdfProgress(null);
	}
}

/** Stops the PDF that is being made, if any. */
export function cancelPdfJob(): void {
	isCancelled = true;
}
