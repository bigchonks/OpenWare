import { withBlankHeader } from "./blank-headers.ts";
import { changeWithin } from "./change-paragraphs.ts";
import type { OpenDocument, OpenSection } from "./open-document.ts";
import {
	type OfficePackage,
	readPart,
	relateParts,
	relationshipsOf,
	withoutRelated,
	withPart,
	withPicture,
} from "./package.ts";
import type { PictureInfo } from "./picture-file.ts";
import { readWatermark, type WatermarkShape } from "./read-watermark.ts";
import { watermarkRun } from "./watermark-run.ts";
import { withoutWatermarks } from "./watermarks.ts";
import { childElements, childrenNamed, element, withChildren, type XmlElement } from "./xml.ts";

/** The kinds of header that a watermark goes into, the one that most pages show first. */
const KINDS = ["primary", "first", "even"] as const;

type Kind = (typeof KINDS)[number];

/** A picture as a document stores it. */
type WatermarkImage = Pick<PictureInfo, "extension" | "type"> & {
	readonly bytes: Uint8Array;
};

/** A watermark that is put into headers, and its picture where it is one. */
export interface NewWatermark {
	readonly shape: WatermarkShape;
	readonly image?: WatermarkImage;
}

/** The path of the header of a kind that a section has, its own or that of the last one before with any, whether its pages show that kind or not. */
function headerPart(document: OpenDocument, section: OpenSection, kind: Kind): string | undefined {
	const { pack, main, sections } = document;
	const targets = new Map(relationshipsOf(pack, main).map(({ id, target }) => [id, target]));
	const upTo = sections.slice(0, sections.indexOf(section) + 1);
	const paths = upTo.flatMap(({ headers }) => targets.get(headers[kind] ?? "") ?? []);
	return paths.findLast((path) => pack.parts.has(path));
}

/** The paths of the headers that some sections have, each once. */
function headerParts(document: OpenDocument, sections: readonly OpenSection[]): string[] {
	const paths = sections.flatMap((section) =>
		KINDS.flatMap((kind) => headerPart(document, section, kind) ?? []),
	);
	return [...new Set(paths)];
}

/** The document with a header of each kind for some sections to have, empty ones where they had none. */
function withEveryHeader(document: OpenDocument, sections: readonly OpenSection[]): OpenDocument {
	const isMissing = (kind: Kind) =>
		sections.some((section) => headerPart(document, section, kind) === undefined);
	return KINDS.filter(isMissing).reduce(
		(filled, kind) => withBlankHeader(filled, { side: "header", kind }),
		document,
	);
}

/** The ids of the relationships that an element and those in it name. */
function relationIds(holder: XmlElement): string[] {
	const own = Object.entries(holder.attributes).filter(([name]) => name.startsWith("r:"));
	return [...own.map(([, id]) => id), ...childElements(holder).flatMap(relationIds)];
}

/** The package without the watermark of the header at a path, and without its picture where nothing else shows that. */
function clearedOf(pack: OfficePackage, part: string): OfficePackage {
	const root = readPart(pack, part);
	const cleared = withoutWatermarks(root);
	if (cleared === root) return pack;
	const kept = new Set(relationIds(cleared));
	const lost = relationIds(root).filter((id) => !kept.has(id));
	return lost.reduce((rest, id) => withoutRelated(rest, part, id), withPart(pack, part, cleared));
}

/** The first paragraph in an element, one directly in it before those further inside. */
function firstParagraph(holder: XmlElement): XmlElement | undefined {
	const [own] = childrenNamed(holder, "w:p");
	if (own !== undefined) return own;
	for (const child of childElements(holder)) {
		const inside = firstParagraph(child);
		if (inside !== undefined) return inside;
	}
	return undefined;
}

/** A paragraph with a run before its text. */
function startedWith(paragraph: XmlElement, run: XmlElement): XmlElement {
	const isProperties = ({ name }: XmlElement) => name === "w:pPr";
	const properties = childElements(paragraph).filter(isProperties);
	const content = childElements(paragraph).filter((each) => !isProperties(each));
	return withChildren(paragraph, [...properties, run, ...content]);
}

/** A header with a run at the start of its text. */
function withRun(root: XmlElement, run: XmlElement): XmlElement {
	const first = firstParagraph(root);
	if (first === undefined) return withChildren(root, [...root.children, element("w:p", {}, [run])]);
	return changeWithin(root, new Map([[first, (inside) => startedWith(inside, run)]]));
}

/** Puts one watermark into headers, all of which share the one copy of its picture. */
class WatermarkWriter {
	private readonly watermark: NewWatermark;
	/** The path of the picture once a header has it. */
	private path: string | undefined;

	constructor(watermark: NewWatermark) {
		this.watermark = watermark;
	}

	/** The package with the watermark in the header at a path. */
	write(pack: OfficePackage, part: string): OfficePackage {
		const { pack: holder, shape } = this.related(pack, part);
		const number = [...holder.parts.keys()].indexOf(part) + 1;
		const run = watermarkRun(shape, number);
		return withPart(holder, part, withRun(readPart(holder, part), run));
	}

	/** The package where the header leads to the picture, and the watermark as that header writes it. */
	private related(pack: OfficePackage, part: string) {
		const { shape, image } = this.watermark;
		const { look } = shape;
		if (image === undefined || look.kind === "text") return { pack, shape };
		const added =
			this.path === undefined
				? withPicture(pack, part, image)
				: relateParts(pack, part, "image", this.path);
		this.path = relationshipsOf(added.pack, part).find(({ id }) => id === added.id)?.target;
		return { pack: added.pack, shape: { ...shape, look: { ...look, relation: added.id } } };
	}
}

/** The document's package without the watermarks of some sections, the same one where they have none. */
export function withoutSectionWatermarks(
	document: OpenDocument,
	sections: readonly OpenSection[],
): OfficePackage {
	return headerParts(document, sections).reduce(clearedOf, document.pack);
}

/** The document's package with a watermark in every header of some sections, in place of the one there. */
export function withSectionWatermark(
	before: OpenDocument,
	sections: readonly OpenSection[],
	watermark: NewWatermark,
): OfficePackage {
	const document = withEveryHeader(before, sections);
	const places = new Set(sections.map((section) => before.sections.indexOf(section)));
	const chosen = document.sections.filter((_, place) => places.has(place));
	const writer = new WatermarkWriter(watermark);
	return headerParts(document, chosen).reduce(
		(pack, part) => writer.write(pack, part),
		withoutSectionWatermarks(document, chosen),
	);
}

/** The watermark that a section has, with the path of the header that holds it. */
export function sectionWatermark(
	document: OpenDocument,
	section: OpenSection,
): { readonly part: string; readonly shape: WatermarkShape } | undefined {
	const [found] = headerParts(document, [section]).flatMap((part) => {
		const shape = readWatermark(readPart(document.pack, part));
		return shape === null ? [] : [{ part, shape }];
	});
	return found;
}
