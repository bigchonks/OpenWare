import fontkit from "@pdf-lib/fontkit";
import type { PDFDocument, PDFFont, PDFImage } from "pdf-lib";
import { canDraw, drawPicture } from "./draw-picture.ts";
import { withEvenGlyphs } from "./even-glyphs.ts";
import type { ImageStep } from "./image-steps.ts";
import type { OfficePackage } from "./package.ts";
import { adjustedPicture, drawablePicture } from "./picture-pixels.ts";
import { type PictureType, pictureType } from "./picture-type.ts";
import { PLAIN_LETTERS, type TextFace } from "./text-faces.ts";

/** The picture as PNG, for the kinds that a PDF cannot hold. Rejects outside of a browser. */
async function asPng(bytes: Uint8Array, type: PictureType): Promise<Uint8Array> {
	if (!canDraw()) throw new Error("Only a browser draws this kind of picture");
	const { image, size } = await drawablePicture(bytes, type);
	return drawPicture(image, size, "image/png");
}

/** The fonts and images of a PDF, each put into it once however often its pages show it. */
export class PdfResources {
	readonly document: PDFDocument;
	private readonly pack: OfficePackage;
	private readonly fonts = new Map<TextFace, Promise<PDFFont>>();
	private readonly images = new Map<string, Promise<PDFImage | undefined>>();

	/** `pack` is the presentation whose images the pages show. */
	constructor(document: PDFDocument, pack: OfficePackage) {
		this.document = document;
		this.pack = pack;
		document.registerFontkit(fontkit);
	}

	font(face: TextFace): Promise<PDFFont> {
		const known = this.fonts.get(face);
		if (known !== undefined) return known;
		const options = { subset: true, features: PLAIN_LETTERS };
		const embedding = this.document.embedFont(withEvenGlyphs(face.bytes), options);
		this.fonts.set(face, embedding);
		return embedding;
	}

	/** The image at a path of the presentation with its pixels changed by `steps`, or undefined for one that cannot be read, which shows nothing. */
	image(path: string, steps: readonly ImageStep[] = []): Promise<PDFImage | undefined> {
		const key = JSON.stringify([path, steps]);
		const known = this.images.get(key);
		if (known !== undefined) return known;
		const embedding = this.embedImage(path, steps).catch(() => undefined);
		this.images.set(key, embedding);
		return embedding;
	}

	private async embedImage(
		path: string,
		steps: readonly ImageStep[],
	): Promise<PDFImage | undefined> {
		const bytes = this.pack.parts.get(path);
		const type = bytes instanceof Uint8Array ? pictureType(bytes) : undefined;
		if (!(bytes instanceof Uint8Array) || type === undefined) return undefined;
		const adjusted = steps.length === 0 ? undefined : await adjustedPicture(bytes, steps);
		if (adjusted !== undefined) return this.document.embedPng(adjusted);
		if (type.extension === ".jpeg") return this.document.embedJpg(bytes);
		const png = type.extension === ".png" ? bytes : await asPng(bytes, type);
		return this.document.embedPng(png);
	}
}
