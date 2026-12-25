import type { PressPlace } from "@openware/tool-sdk/headless";
import {
	type PDFArray,
	type PDFDocument,
	PDFHexString,
	PDFName,
	type PDFPage,
	type PDFRef,
	PDFString,
} from "pdf-lib";
import { bookmarkNamed } from "./bookmarks.ts";
import { headingsIn } from "./headings.ts";
import type { Layout } from "./layout.ts";
import { offsetToX } from "./lines.ts";
import type { LinkTarget } from "./link-target.ts";
import { lineAt } from "./movement.ts";
import type { Area, Canvas } from "./pdf-canvas.ts";
import type { PdfTags, Tag } from "./pdf-tags.ts";

/** The addresses that a PDF may open. */
const OPENED = /^(?:https?|mailto):/i;

/** The name of the place that leads to the start of a document. */
const TOP = "_top";

/** Where the corner and size of something on a page of the document are on the sheet that holds it. */
interface DrawnPage {
	readonly page: PDFPage;
	placeOf(x: number, y: number): readonly [number, number];
}

interface LinkArea {
	readonly page: PDFPage;
	readonly rectangle: readonly number[];
	readonly target: LinkTarget;
	readonly tag: Tag | undefined;
}

/** An address in the characters that a PDF writes one with. */
function writtenAddress(address: string): string {
	const plain = address.replace(/\p{Cs}/gu, "").replace(/[^!-~]/gu, encodeURIComponent);
	return plain.replace(/[\\()]/g, (character) => `\\${character}`);
}

/** The links of a PDF and its bookmarks, which can lead only to the pages that it holds. */
export class PdfLinks {
	private readonly pdf: PDFDocument;
	private readonly layout: Layout;
	private readonly tags: PdfTags;
	private readonly areas: LinkArea[] = [];
	/** The pages of the document that are drawn, by their places from 0. */
	private readonly pages = new Map<number, DrawnPage>();

	constructor(pdf: PDFDocument, layout: Layout, tags: PdfTags) {
		this.pdf = pdf;
		this.layout = layout;
		this.tags = tags;
	}

	/** Remembers where a page of the document is drawn, whose corner is that of the canvas now. */
	addPage(place: number, canvas: Canvas): void {
		this.pages.set(place, { page: canvas.page, placeOf: canvas.placing() });
	}

	/** Has an area of the drawing lead somewhere. */
	add(canvas: Canvas, area: Area, target: LinkTarget, tag: Tag | undefined): void {
		const { left, top, width, height } = area;
		const placeOf = canvas.placing();
		const corners = [
			placeOf(left, top),
			placeOf(left + width, top),
			placeOf(left, top + height),
			placeOf(left + width, top + height),
		];
		const across = corners.map(([x]) => x);
		const up = corners.map(([, y]) => y);
		const least = [Math.min(...across), Math.min(...up)];
		const rectangle = [...least, Math.max(...across), Math.max(...up)];
		this.areas.push({ page: canvas.page, rectangle, target, tag });
	}

	/** Writes the links to the PDF. */
	finish(): void {
		const { context } = this.pdf;
		for (const { page, rectangle, target, tag } of this.areas) {
			const leads = this.actionOf(target);
			if (leads === undefined) continue;
			const ref = context.nextRef();
			const parent = this.tags.annotate(page, ref, tag);
			const annotation = context.obj({
				...{ Type: "Annot", Subtype: "Link", Rect: [...rectangle], Border: [0, 0, 0], F: 4 },
				...leads,
				...(parent === undefined ? {} : { StructParent: parent }),
			});
			const { address, place, screenTip } = target;
			const contents = PDFHexString.fromText(screenTip ?? address ?? place ?? "");
			annotation.set(PDFName.of("Contents"), contents);
			context.assign(ref, annotation);
			page.node.addAnnot(ref);
		}
	}

	/** Writes a bookmark for each heading on the pages, inside that of the heading it is under. */
	addBookmarks(): void {
		const { context, catalog } = this.pdf;
		const root = context.nextRef();
		const top: Bookmark = { ref: root, level: 0, title: "", inside: [] };
		const open = [top];
		for (const { paragraph, level, text } of headingsIn(this.layout.document)) {
			const place = { in: paragraph.story.where, paragraph: paragraph.number, offset: 0 };
			const destination = this.destinationOf(place);
			if (destination === undefined) continue;
			while ((open.at(-1)?.level ?? 0) >= level) open.pop();
			const label = this.layout.labelOf(paragraph) ?? "";
			const title = `${label} ${text}`.trim();
			const bookmark = { ref: context.nextRef(), level, title, destination, inside: [] };
			open.at(-1)?.inside.push(bookmark);
			open.push(bookmark);
		}
		if (top.inside.length === 0) return;
		this.writeBookmarks(top);
		catalog.set(PDFName.of("Outlines"), root);
		catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
	}

	private writeBookmarks(bookmark: Bookmark, around: Readonly<Record<string, PDFRef>> = {}): void {
		const { context } = this.pdf;
		const { ref, title, destination, inside } = bookmark;
		const [first, last] = [inside[0], inside.at(-1)];
		const ends =
			first && last ? { First: first.ref, Last: last.ref, Count: countInside(bookmark) } : {};
		const written = context.obj({ ...around, ...ends });
		if (destination !== undefined) {
			written.set(PDFName.of("Title"), PDFHexString.fromText(title));
			written.set(PDFName.of("Dest"), destination);
		}
		context.assign(ref, written);
		for (const [at, each] of inside.entries()) {
			const [before, after] = [inside[at - 1], inside[at + 1]];
			this.writeBookmarks(each, {
				Parent: ref,
				...(before === undefined ? {} : { Prev: before.ref }),
				...(after === undefined ? {} : { Next: after.ref }),
			});
		}
	}

	private actionOf({ address, place }: LinkTarget) {
		if (address !== null) {
			if (!OPENED.test(address)) return undefined;
			return { A: { S: "URI", URI: PDFString.of(writtenAddress(address)) } };
		}
		const start = this.startOf(place ?? "");
		const destination = start && this.destinationOf(start);
		return destination && { Dest: destination };
	}

	private startOf(place: string): PressPlace | undefined {
		const found = bookmarkNamed(this.layout.document, place);
		if (found !== undefined) return found.start;
		return place === TOP ? { in: null, paragraph: 1, offset: 0 } : undefined;
	}

	/** Where a place of the document is in the PDF, or undefined for one on a page that is left out. */
	private destinationOf(place: PressPlace): PDFArray | undefined {
		const line = lineAt(this.layout, place);
		const drawn = line && this.pages.get(line.page);
		if (line === undefined || drawn === undefined) return undefined;
		const [x, y] = drawn.placeOf(line.left + offsetToX(line.box.line, place.offset), line.top);
		return this.pdf.context.obj([drawn.page.ref, "XYZ", x, y, null]);
	}
}

/** A bookmark with those inside it, or what holds the outermost ones. */
interface Bookmark {
	readonly ref: PDFRef;
	readonly level: number;
	readonly title: string;
	readonly destination?: PDFArray;
	readonly inside: Bookmark[];
}

/** How many bookmarks show below one, those inside others too. */
function countInside({ inside }: Bookmark): number {
	return inside.reduce((total, each) => total + 1 + countInside(each), 0);
}
