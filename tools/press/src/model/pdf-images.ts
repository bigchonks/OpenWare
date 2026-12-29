import type { PDFDocument, PDFRef } from "pdf-lib";
import { adjustPixels, changesPixels, lookKey } from "./adjust-pixels.ts";
import { canDraw, drawPicture, loadPicture } from "./draw-picture.ts";
import { type Drawing, shownImages } from "./drawing.ts";
import type { LaidPage } from "./layout.ts";
import type { OfficePackage } from "./package.ts";
import { type PictureInfo, readPicture } from "./picture-file.ts";
import type { PictureLook } from "./picture-look.ts";
import type { Pixels } from "./pixels.ts";
import { readPixels } from "./read-pixels.ts";

/** The most pixels along a side of a picture that is drawn anew. */
const MOST_PIXELS = 4096;

/** How many times its own size a picture made of lines is drawn at, so that it stays sharp. */
const LINE_DETAIL = 4;

/** A picture at a path, with what changes how it looks. */
interface LookedImage {
	readonly path: string;
	readonly look?: PictureLook | undefined;
}

function imagesIn(drawing: Drawing): LookedImage[][] {
	const { look } = drawing;
	const own = shownImages(drawing).map((path) => ({ path, look }));
	return [own, ...drawing.children.flatMap(imagesIn)];
}

/** The copies of each picture that a page shows, the best first. */
function imagesOn({ lines, objects, watermark }: LaidPage): LookedImage[][] {
	const all = [...lines, ...objects.flatMap((object) => object.lines)];
	const plain = [watermark?.image, ...all.map(({ box }) => box.label?.image)];
	return [
		...objects.flatMap(({ drawing }) => imagesIn(drawing)),
		...plain.map((path) => (path === undefined ? [] : [{ path }])),
	];
}

/** What tells apart the pictures that a PDF holds, which has one in each look that changes its pixels. */
function keyOf({ path, look }: LookedImage): string {
	return look === undefined || !changesPixels(look) ? path : `${path} ${lookKey(look)}`;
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
		for (const copies of imagesOn(page)) await this.readFirst(copies);
	}

	/** Reads the first of a picture's copies that a PDF can show. */
	private async readFirst(copies: readonly LookedImage[]): Promise<void> {
		for (const copy of copies) {
			const key = keyOf(copy);
			if (!this.images.has(key)) {
				this.images.set(key, (await this.adjusted(copy)) ?? (await this.embed(copy.path)));
			}
			if (this.at(copy) !== undefined) return;
		}
	}

	/** A picture in its look, or undefined for one that is damaged or cannot be drawn. */
	at(image: LookedImage): PDFRef | undefined {
		return this.images.get(keyOf(image));
	}

	/** A picture with its pixels changed by its look, or undefined for one that keeps them or whose pixels cannot be read here. */
	private async adjusted({ path, look }: LookedImage): Promise<PDFRef | undefined> {
		const bytes = this.pack.parts.get(path);
		if (look === undefined || !changesPixels(look) || !(bytes instanceof Uint8Array)) {
			return undefined;
		}
		const scale = readPicture(bytes)?.extension === "svg" ? LINE_DETAIL : 1;
		const pixels = await readPixels(bytes, { scale, most: MOST_PIXELS });
		if (pixels === undefined) return undefined;
		adjustPixels(pixels, look);
		return this.embedPixels(pixels);
	}

	private embedPixels({ width, height, data }: Pixels): PDFRef {
		const { context } = this.pdf;
		const colours = data.filter((_, at) => at % 4 !== 3);
		const opacities = data.filter((_, at) => at % 4 === 3);
		const image = {
			...{ Type: "XObject", Subtype: "Image", BitsPerComponent: 8 },
			...{ Width: width, Height: height },
		};
		const grey = { ...image, ColorSpace: "DeviceGray" };
		const mask = opacities.every((each) => each === 255)
			? undefined
			: context.register(context.flateStream(new Uint8Array(opacities), grey));
		const coloured = { ...image, ColorSpace: "DeviceRGB", SMask: mask };
		return context.register(context.flateStream(new Uint8Array(colours), coloured));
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
