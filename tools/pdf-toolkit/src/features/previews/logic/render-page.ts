import { getDocument } from "pdfjs-dist";

/** The longest side, in pixels, a page's picture is drawn at; the slider scales it down. */
const DRAWN_SIZE = 640;

/** Draws the first page of the PDF in `data` on `canvas`, on white, with its rotation. */
export async function renderPage(data: Uint8Array, canvas: HTMLCanvasElement): Promise<void> {
	const task = getDocument({ data });
	try {
		const pdf = await task.promise;
		const page = await pdf.getPage(1);
		const base = page.getViewport({ scale: 1 });
		const viewport = page.getViewport({
			scale: DRAWN_SIZE / Math.max(base.width, base.height),
		});
		canvas.width = Math.round(viewport.width);
		canvas.height = Math.round(viewport.height);
		await page.render({ canvas, viewport }).promise;
	} finally {
		await task.destroy();
	}
}
