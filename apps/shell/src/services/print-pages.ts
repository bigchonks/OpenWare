import { OpenwareError } from "@openware/tool-sdk";
import {
	AnnotationMode,
	GlobalWorkerOptions,
	getDocument,
	type PDFDocumentProxy,
	type PDFPageProxy,
} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerUrl;

const POINTS_PER_INCH = 72;
/** What an office printer prints. */
const DOTS_PER_INCH = 300;
/** The largest canvas every browser draws. A bigger page gets fewer dots per inch. */
const MAX_PIXELS = 16_000_000;

/** The scale that draws a page of `width` x `height` points for the printer. */
export function printScale(width: number, height: number): number {
	const wanted = DOTS_PER_INCH / POINTS_PER_INCH;
	return Math.min(wanted, Math.sqrt(MAX_PIXELS / (width * height)));
}

interface Size {
	width: number;
	height: number;
}

/** The rules that give every page its own paper size, and each size's name in `page`. */
export function paperRules(sizes: readonly Size[]): { css: string; names: string[] } {
	const papers = new Map<string, string>();
	const names = sizes.map(({ width, height }) => {
		const size = `${width}pt ${height}pt`;
		const name = papers.get(size) ?? `sheet-${papers.size + 1}`;
		papers.set(size, name);
		return name;
	});
	const [first] = papers.keys();
	const rules = [...papers].map(([size, name]) => `@page ${name} { size: ${size}; margin: 0; }`);
	return { css: [`@page { size: ${first}; margin: 0; }`, ...rules].join("\n"), names };
}

async function picture(page: PDFPageProxy): Promise<{ image: HTMLImageElement; size: Size }> {
	const { width, height } = page.getViewport({ scale: 1 });
	const viewport = page.getViewport({ scale: printScale(width, height) });
	const canvas = document.createElement("canvas");
	canvas.width = Math.floor(viewport.width);
	canvas.height = Math.floor(viewport.height);
	await page.render({
		canvas,
		viewport,
		intent: "print",
		annotationMode: AnnotationMode.ENABLE,
	}).promise;
	const drawn = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
	canvas.width = 0;
	canvas.height = 0;
	if (drawn === null) throw new OpenwareError("INTERNAL", "A page could not be drawn");
	const image = new Image();
	image.className = "print-pages__page";
	image.alt = "";
	await new Promise((resolve, reject) => {
		image.onload = resolve;
		image.onerror = reject;
		image.src = URL.createObjectURL(drawn);
	});
	return { image, size: { width, height } };
}

function release(pages: HTMLElement): void {
	for (const image of pages.querySelectorAll("img")) URL.revokeObjectURL(image.src);
	pages.remove();
}

async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
	try {
		// A copy: pdf.js hands the bytes to its worker, and the caller keeps its own.
		return await getDocument({ data: new Uint8Array(data.slice(0)) }).promise;
	} catch {
		throw new OpenwareError("INVALID_REQUEST", "The PDF is damaged or has a password");
	}
}

/**
 * Puts the PDF's pages on the page as pictures that show only in print, for browsers that cannot
 * print a PDF from a page. pdf.js draws them and runs no script a PDF holds. Returns what removes
 * them.
 */
export async function showPages(data: ArrayBuffer): Promise<() => void> {
	const pdf = await openPdf(data);
	const pages = document.createElement("div");
	pages.className = "print-pages";
	pages.setAttribute("aria-hidden", "true");
	const sizes: Size[] = [];
	try {
		for (let number = 1; number <= pdf.numPages; number += 1) {
			const { image, size } = await picture(await pdf.getPage(number));
			pages.append(image);
			sizes.push(size);
		}
	} catch (error) {
		release(pages);
		throw error;
	} finally {
		await pdf.loadingTask.destroy();
	}
	const { css, names } = paperRules(sizes);
	const paper = new CSSStyleSheet();
	paper.replaceSync(css);
	for (const [index, image] of [...pages.querySelectorAll("img")].entries()) {
		const size = sizes[index];
		if (size === undefined) continue;
		image.style.width = `${size.width}pt`;
		image.style.height = `${size.height}pt`;
		image.style.setProperty("page", names[index] ?? "auto");
	}
	document.adoptedStyleSheets = [...document.adoptedStyleSheets, paper];
	document.body.append(pages);
	return () => {
		document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== paper);
		release(pages);
	};
}
