import fontkit from "@pdf-lib/fontkit";
import type { PDFDocument, PDFFont, PDFImage } from "pdf-lib";
import { canDraw, drawPicture, loadPicture } from "./draw-picture.ts";
import { withEvenGlyphs } from "./even-glyphs.ts";
import type { OfficePackage } from "./package.ts";
import { pictureSize } from "./picture-size.ts";
import { type PictureType, pictureType } from "./picture-type.ts";
import { sizedSvg } from "./svg-root.ts";
import type { TextFace } from "./text-faces.ts";

/** The features that draw several characters as one, which the width of a line is measured without. */
const PLAIN_LETTERS = { liga: false, clig: false, calt: false };

/** The longest side in pixels of an SVG picture drawn for a PDF. */
const DRAWN_SIDE = 2400;

/** The picture as PNG, for the kinds that a PDF cannot hold. Rejects outside of a browser. */
async function asPng(
	bytes: Uint8Array,
	{ extension, mediaType }: PictureType,
): Promise<Uint8Array> {
	if (!canDraw()) throw new Error("Only a browser draws this kind of picture");
	const isSvg = extension === ".svg";
	const image = await loadPicture(isSvg ? sizedSvg(bytes) : bytes, mediaType);
	const usual = { width: image.naturalWidth, height: image.naturalHeight };
	const { width, height } = pictureSize(bytes, extension) ?? usual;
	const scale = isSvg ? DRAWN_SIDE / Math.max(width, height) : 1;
	return drawPicture(image, { width: width * scale, height: height * scale }, "image/png");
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

	/** The image at a path of the presentation, or undefined for one that cannot be read, which shows nothing. */
	image(path: string): Promise<PDFImage | undefined> {
		const known = this.images.get(path);
		if (known !== undefined) return known;
		const embedding = this.embedImage(path).catch(() => undefined);
		this.images.set(path, embedding);
		return embedding;
	}

	private async embedImage(path: string): Promise<PDFImage | undefined> {
		const bytes = this.pack.parts.get(path);
		const type = bytes instanceof Uint8Array ? pictureType(bytes) : undefined;
		if (!(bytes instanceof Uint8Array) || type === undefined) return undefined;
		if (type.extension === ".jpeg") return this.document.embedJpg(bytes);
		const png = type.extension === ".png" ? bytes : await asPng(bytes, type);
		return this.document.embedPng(png);
	}
}
