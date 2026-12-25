import type { PDFDocument, PDFRef } from "pdf-lib";
import type { Drawing } from "./drawing.ts";
import { imageUrl } from "./image-url.ts";
import type { LaidPage } from "./layout.ts";
import type { OfficePackage } from "./package.ts";
import { type PictureInfo, readPicture } from "./picture-file.ts";

/** The most pixels along a side of a picture that is drawn anew. */
const MOST_PIXELS = 4096;

/** How many times its own size a picture made of lines is drawn at, so that it stays sharp. */
const LINE_DETAIL = 4;

/** The picture that an object shows, or that fills it. */
export function shownImage({ image, fill }: Pick<Drawing, "image" | "fill">): string | null {
	return image ?? fill.image;
}

function imagesIn(drawing: Drawing): string[] {
	return [shownImage(drawing) ?? [], ...drawing.children.map(imagesIn)].flat();
}

/** The paths of the pictures that a page shows. */
function imagesOn({ lines, objects }: LaidPage): string[] {
	const all = [...lines, ...objects.flatMap((object) => object.lines)];
	return [
		...objects.flatMap(({ drawing }) => imagesIn(drawing)),
		...all.flatMap(({ box }) => box.label?.image ?? []),
	];
}

/** A picture of a kind that PDF does not hold, drawn anew as a PNG, or undefined where there is no browser to draw it. */
async function redrawn(path: string, info: PictureInfo): Promise<Uint8Array | undefined> {
	const url = imageUrl(path);
	if (url === undefined || typeof document === "undefined") return undefined;
	const image = document.createElement("img");
	image.src = url;
	await image.decode();
	const detail = info.extension === "svg" ? LINE_DETAIL : 1;
	const scale = Math.min(detail, MOST_PIXELS / Math.max(info.width, info.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(info.width * scale));
	canvas.height = Math.max(1, Math.round(info.height * scale));
	canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
	const blob = await new Promise<Blob | null>((resolve) => {
		canvas.toBlob(resolve, "image/png");
	});
	return blob === null ? undefined : new Uint8Array(await blob.arrayBuffer());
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
		for (const path of imagesOn(page)) {
			if (!this.images.has(path)) this.images.set(path, await this.embed(path));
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
			const png = info.extension === "png" ? bytes : await redrawn(path, info);
			return png && (await this.pdf.embedPng(png)).ref;
		} catch {
			return undefined;
		}
	}
}
