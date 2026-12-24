import type { PressPlace } from "@openware/tool-sdk/headless";
import { type Drawing, holdsObject } from "./drawing.ts";
import { readInline, spansWithin } from "./inline.ts";
import { type LinkTarget, readLinkTarget } from "./link-target.ts";
import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, relationshipsOf } from "./package.ts";
import { paragraphAt } from "./places.ts";
import { cursorPlace, isEmpty, type Selection } from "./selection.ts";
import { type ParagraphBlock, paragraphsWithin } from "./stories.ts";
import { selectedParts } from "./text-parts.ts";

/** A link on text, and the characters of its paragraph that it is on. */
export interface TextLink extends LinkTarget {
	readonly paragraph: ParagraphBlock;
	readonly start: number;
	readonly end: number;
}

/** Reads the links of paragraphs, the relationships of each part once. */
class LinkReader {
	private readonly pack: OfficePackage;
	private readonly targets = new Map<string, ReadonlyMap<string, string>>();

	constructor(pack: OfficePackage) {
		this.pack = pack;
	}

	read(paragraph: ParagraphBlock): TextLink[] {
		const { pieces, spans } = readInline(paragraph.element);
		if (!pieces.some((piece) => piece.inLink)) return [];
		return spansWithin(spans)
			.filter(({ element, start, end }) => element.name === "w:hyperlink" && start < end)
			.map(({ element: { attributes }, start, end }) => {
				const target = this.targetsOf(paragraph.story.part).get(attributes["r:id"] ?? "");
				const { "w:anchor": anchor, "w:tooltip": tooltip } = attributes;
				return { paragraph, start, end, ...readLinkTarget({ target, anchor, tooltip }) };
			});
	}

	private targetsOf(part: string): ReadonlyMap<string, string> {
		const known = this.targets.get(part);
		if (known !== undefined) return known;
		const read = new Map(relationshipsOf(this.pack, part).map(({ id, target }) => [id, target]));
		this.targets.set(part, read);
		return read;
	}
}

const links = new WeakMap<OpenDocument, readonly TextLink[]>();

/** The links on the text of a document, in the order of its texts. */
export function linksIn(document: OpenDocument): readonly TextLink[] {
	const known = links.get(document);
	if (known !== undefined) return known;
	const reader = new LinkReader(document.pack);
	const read = document.stories
		.flatMap(paragraphsWithin)
		.flatMap((paragraph) => reader.read(paragraph));
	links.set(document, read);
	return read;
}

/** The link that the character after a place is in. */
export function linkAt(document: OpenDocument, place: PressPlace): TextLink | undefined {
	const paragraph = paragraphAt(document, place);
	return linksIn(document).find(
		(link) => link.paragraph === paragraph && link.start <= place.offset && place.offset < link.end,
	);
}

/** The links on the selected text or cells, or the one the cursor is in. */
export function linksOnText(document: OpenDocument, selected: Selection): readonly TextLink[] {
	const cursor = cursorPlace(selected);
	if (selected.kind === "objects" || cursor === undefined) return [];
	if (selected.kind === "text" && isEmpty(selected)) {
		const link = linkAt(document, cursor);
		return link === undefined ? [] : [link];
	}
	const parts = selectedParts(document, selected);
	return linksIn(document).filter((link) =>
		parts.some(
			({ paragraph, from, to }) =>
				paragraph === link.paragraph && from < link.end && link.start < to,
		),
	);
}

/** The object with a name in a drawing, which is itself or one inside it. */
function drawingNamed(drawing: Drawing, name: string): Drawing | undefined {
	if (drawing.name === name) return drawing;
	const holder = drawing.children.find((child) => holdsObject(child, name));
	return holder && drawingNamed(holder, name);
}

/** An object and the paragraph whose text it is in. */
export interface FoundObject {
	readonly drawing: Drawing;
	readonly paragraph: ParagraphBlock;
}

/** The selected objects. */
export function selectedObjects(document: OpenDocument, selected: Selection): FoundObject[] {
	if (selected.kind !== "objects") return [];
	return selected.names.flatMap((name) =>
		document.drawings.flatMap(({ drawing, paragraph }) => {
			const found = drawingNamed(drawing, name);
			return found === undefined ? [] : [{ drawing: found, paragraph }];
		}),
	);
}

/** Where the links on what is selected lead, or the link the cursor is in. */
export function selectedLinks(document: OpenDocument, selected: Selection): LinkTarget[] {
	const onObjects = selectedObjects(document, selected).flatMap(
		({ drawing }) => drawing.link ?? [],
	);
	return [...linksOnText(document, selected), ...onObjects];
}
