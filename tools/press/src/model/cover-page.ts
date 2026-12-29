import { buildingBlock, galleryOf } from "./building-block.ts";
import { changeWithin } from "./change-paragraphs.ts";
import type { CoverDesign, CoverShape, CoverText } from "./cover-designs.ts";
import { type CoverTexts, coverTexts } from "./cover-texts.ts";
import { PAGE_BREAK, textRuns } from "./edit-inline.ts";
import { changeSections } from "./edit-sections.ts";
import { floatingObject } from "./floating-object.ts";
import { promptControl } from "./header-designs.ts";
import { newObject } from "./new-object.ts";
import { type OpenDocument, type OpenSection, openDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { withPageNumbering } from "./page-numbering.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { runLook } from "./run-look.ts";
import { galleryShape, shapeObjectName } from "./shape-gallery.ts";
import { shapePaint } from "./shape-paint.ts";
import { shapeProperties } from "./shape-properties.ts";
import type { Story } from "./stories.ts";
import { newTextBody } from "./text-body.ts";
import { colourElement } from "./text-colour.ts";
import type { Theme } from "./theme.ts";
import { insertedParagraphs } from "./tracked-text.ts";
import { twipsOf } from "./units.ts";
import { isBareParagraph } from "./watermarks.ts";
import { childElements, element, withChildren, type XmlElement } from "./xml.ts";

/** The gallery that files name for cover pages. */
const GALLERY = "Cover Pages";

/** About how high a line of text is, in sizes of the text. */
const LINE_HEIGHT = 1.35;

/** The room that the line with the page break takes, in points. */
const LAST_LINE = 24;

/** How far the lines above and below a paragraph are from its text, in points. */
const RULE_SPACE = 6;

const NOTHING_TYPED: CoverTexts = { fields: new Map(), others: [] };

// The cover page that is there

function bodyOf({ body }: OpenDocument): XmlElement {
	const holder = body.trail.at(-1);
	if (holder === undefined) throw new Error("A document has no body");
	return holder;
}

/** The w:sdt that holds the cover page of a document, or undefined where it has none. */
function coverOf(document: OpenDocument): XmlElement | undefined {
	return childElements(bodyOf(document)).find((each) => galleryOf(each) === GALLERY);
}

/** The document with other blocks in its body. */
function withBlocks(
	document: OpenDocument,
	change: (blocks: readonly XmlElement[]) => readonly XmlElement[],
): OpenDocument {
	const { pack, main } = document;
	const replaced = new Map([
		[bodyOf(document), (body: XmlElement) => withChildren(body, change(childElements(body)))],
	]);
	return openDocument(withPart(pack, main, changeWithin(readPart(pack, main), replaced)));
}

/** The document without its cover page, an empty paragraph in its place where nothing else is left. */
function clearedOfCover(document: OpenDocument): OpenDocument {
	const cleared = withBlocks(document, (blocks) => {
		const cover = blocks.find((each) => galleryOf(each) === GALLERY);
		return blocks.filter((each) => each !== cover);
	});
	if (cleared.body.blocks.length > 0) return cleared;
	return withBlocks(cleared, (blocks) => [element("w:p"), ...blocks]);
}

// Section 1

/** A section's setup, a w:sectPr, without the header and footer of its first page. */
function withoutFirstHeaders(setup: XmlElement): XmlElement {
	const isFirst = ({ name, attributes }: XmlElement) =>
		["w:headerReference", "w:footerReference"].includes(name) && attributes["w:type"] === "first";
	return withChildren(
		setup,
		childElements(setup).filter((each) => !isFirst(each)),
	);
}

/** The package whose first page has headers of its own and the number 0. Those that no page showed before do not come back. */
function withCoverNumbers(document: OpenDocument): OfficePackage {
	const first = document.sections.slice(0, 1);
	return changeSections(document, first, (setup, { firstDiffers, numbering }) => {
		const own = firstDiffers ? setup : withoutFirstHeaders(setup);
		return withPageNumbering(withProperty(own, element("w:titlePg")), { ...numbering, start: 0 });
	});
}

function isEmptyStory(story: Story | undefined): boolean {
	return story?.blocks.every((block) => isBareParagraph(block.element)) ?? true;
}

function hasEmptyFirstHeaders({ shown }: OpenSection): boolean {
	return isEmptyStory(shown.header.first) && isEmptyStory(shown.footer.first);
}

/** The package whose first page is one like the others, unless its headers hold text. */
function withoutCoverNumbers(document: OpenDocument): OfficePackage {
	const empty = document.sections.slice(0, 1).filter(hasEmptyFirstHeaders);
	return changeSections(document, document.sections.slice(0, 1), (setup, section) => {
		const { numbering } = section;
		const start = numbering.start === 0 ? undefined : numbering.start;
		const numbered = withPageNumbering(setup, { ...numbering, start });
		return empty.length > 0 ? withoutProperties(numbered, "w:titlePg") : numbered;
	});
}

// Making a cover page

/** How much of the space above its texts a design keeps to fit on the first page of a section with its words on one line each. */
function shareOfSpace({ texts }: CoverDesign, { height, textMargins }: OpenSection): number {
	const room = height - textMargins.top - textMargins.bottom - LAST_LINE;
	const lines = texts.reduce((sum, { size }) => sum + size * LINE_HEIGHT, 0);
	const space = texts.reduce((sum, { above }) => sum + above, 0);
	return Math.min(1, Math.max(0, (room - lines) / space));
}

/** The w:pBdr of the lines above and below a text, if it has any. */
function ruleBorders({ rule }: CoverText, theme: Theme): XmlElement[] {
	if (rule === undefined) return [];
	const colour = colourElement(rule.colour, theme)?.attributes;
	const line = {
		...{ "w:val": "single", "w:sz": rule.width * 8, "w:space": RULE_SPACE },
		...{ "w:color": colour?.["w:val"], "w:themeColor": colour?.["w:themeColor"] },
	};
	return [
		element(
			"w:pBdr",
			{},
			rule.sides.map((side) => element(`w:${side}`, line)),
		),
	];
}

/** The w:spacing of a paragraph some points below the one before it, with nothing after it. */
function spacing(above: number): XmlElement {
	return element("w:spacing", {
		...{ "w:before": twipsOf(above), "w:after": 0 },
		...{ "w:line": 240, "w:lineRule": "auto" },
	});
}

/** Makes the paragraphs of a design on the pages of a document's first section. */
class CoverWriter {
	private readonly document: OpenDocument;
	private readonly section: OpenSection;
	private readonly design: CoverDesign;

	constructor(document: OpenDocument, section: OpenSection, design: CoverDesign) {
		this.document = document;
		this.section = section;
		this.design = design;
	}

	/** The paragraphs with what was typed in them before. The shape is anchored in the first. */
	paragraphs(typed: CoverTexts["fields"]): XmlElement[] {
		const share = shareOfSpace(this.design, this.section);
		return this.design.texts.map((text, at) => {
			const above = text.above * share;
			const before = at === 0 ? this.shape() : [];
			return this.paragraph({ ...text, above }, before, typed.get(text.field));
		});
	}

	private paragraph(
		text: CoverText,
		before: readonly XmlElement[],
		typed: string | undefined,
	): XmlElement {
		const { pack, looks } = this.document;
		const isHeading = text.field === "title";
		const look = runLook({ ...text, isHeading }, looks.theme) ?? element("w:rPr");
		const properties = element("w:pPr", {}, [
			...ruleBorders(text, looks.theme),
			spacing(text.above),
			element("w:jc", { "w:val": text.align }),
			look,
		]);
		const control = promptControl(text.field, pack, look, typed);
		return element("w:p", {}, [properties, ...before, control]);
	}

	/** The run that anchors the design's shape behind the text, if it has one. */
	private shape(): XmlElement[] {
		const { shape } = this.design;
		return shape === undefined ? [] : [this.shapeRun(shape)];
	}

	private shapeRun({ id, isMirrored, areaOn, ...paint }: CoverShape): XmlElement {
		const { left, top, width, height } = areaOn(this.section);
		const { preset } = galleryShape(id);
		const geometry = { preset, width, height, flipH: isMirrored === true };
		return floatingObject({
			identity: newObject(this.document, shapeObjectName(id)),
			across: { from: "page", offset: left },
			down: { from: "page", offset: top },
			...{ width, height, gap: 0, isBackdrop: true },
			shape: element("wps:wsp", {}, [
				element("wps:cNvSpPr"),
				shapeProperties(geometry, shapePaint(paint)),
				newTextBody({}),
			]),
		});
	}
}

/** The package with a cover page before the text, `name` being that of its design, in place of the one there, whose texts it keeps. */
export function withCoverPage(
	before: OpenDocument,
	name: string,
	design: CoverDesign,
): OfficePackage {
	const old = coverOf(before);
	const typed = old === undefined ? NOTHING_TYPED : coverTexts(old);
	const document = old === undefined ? before : clearedOfCover(before);
	const [section] = document.sections;
	if (section === undefined) throw new Error("A document has no section");
	const made = new CoverWriter(document, section, design).paragraphs(typed.fields);
	const end = element("w:p", {}, [
		element("w:pPr", {}, [spacing(0)]),
		...textRuns(PAGE_BREAK, undefined),
	]);
	const content = [...insertedParagraphs(made), ...typed.others, ...insertedParagraphs([end])];
	const cover = buildingBlock(GALLERY, content, name);
	return withCoverNumbers(withBlocks(document, (blocks) => [cover, ...blocks]));
}

/** The package without the document's cover page, the same one where it has none. */
export function withoutCoverPage(document: OpenDocument): OfficePackage {
	if (coverOf(document) === undefined) return document.pack;
	return withoutCoverNumbers(clearedOfCover(document));
}
