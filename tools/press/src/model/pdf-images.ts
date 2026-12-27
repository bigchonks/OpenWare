import type { PDFDocument, PDFRef } from "pdf-lib";
import { canDraw, drawPicture, loadPicture } from "./draw-picture.ts";
import { type Drawing, shownImages } from "./drawing.ts";
import type { LaidPage } from "./layout.ts";
import type { OfficePackage } from "./package.ts";
import { type PictureInfo, readPicture } from "./picture-file.ts";

/** The most pixels along a side of a picture that is drawn anew. */
const MOST_PIXELS = 4096;

/** How many times its own size a picture made of lines is drawn at, so that it stays sharp. */
const LINE_DETAIL = 4;

function imagesIn(drawing: Drawing): string[][] {
	return [shownImages(drawing), ...drawing.children.flatMap(imagesIn)];
}

/** The paths of each picture that a page shows, the best first. */
function imagesOn({ lines, objects, watermark }: LaidPage): string[][] {
	const all = [...lines, ...objects.flatMap((object) => object.lines)];
	return [
		[watermark?.image ?? []].flat(),
		...objects.flatMap(({ drawing }) => imagesIn(drawing)),
		...all.map(({ box }) => [box.label?.image ?? []].flat()),
	];
}

/** A picture of a kind that PDF does not hold, drawn anew as a PNG, or undefined where there is no browser to draw it. */
async function redrawn(bytes: Uint8Array, info: PictureInfo): Promise<Uint8Array | undefined> {
	if (!canDraw()) return undefined;
	const detail = info.extension === "svg" ? LINE_DETAIL : 1;
	const scale = Math.min(detail, MOST_PIXELS / Math.max(info.width, info.height));
	const size = { width: info.width * scale, height: info.height * scale };
	return drawPicture(await loadPicture(bytes, info.type), size, "image/png");
}

/** The pictures of a PDF, each once and at its own resolution. */
export class PdfImages {
	private readonly pdf: PDFDocument;
	private readonly pack: OfficePackage;
	private readonly images = new Map<string, PDFRef | undefined>();

	constructor(pdf: PDFDocument, pack: OfficePackage) {
		this.pdf = pdf;
		this.pack = pack;
	}

	/** Reads the pictures of a page, before it is drawn. */
	async read(page: LaidPage): Promise<void> {
		for (const paths of imagesOn(page)) await this.readFirst(paths);
	}

	/** Reads the first of a picture's copies that a PDF can show. */
	private async readFirst(paths: readonly string[]): Promise<void> {
		for (const path of paths) {
			if (!this.images.has(path)) this.images.set(path, await this.embed(path));
			if (this.at(path) !== undefined) return;
		}
	}

	/** The picture at a path, or undefined for one that is damaged or cannot be drawn. */
	at(path: string): PDFRef | undefined {
		return this.images.get(path);
	}

	private async embed(path: string): Promise<PDFRef | undefined> {
		const bytes = this.pack.parts.get(path);
		const info = bytes instanceof Uint8Array ? readPicture(bytes) : undefined;
		if (!(bytes instanceof Uint8Array) || info === undefined) return undefined;
		try {
			if (info.extension === "jpeg") return (await this.pdf.embedJpg(bytes)).ref;
			const png = info.extension === "png" ? bytes : await redrawn(bytes, info);
			return png && (await this.pdf.embedPng(png)).ref;
		} catch {
			return undefined;
		}
	}
}
