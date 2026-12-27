import type { PressHeaderKind } from "@openware/tool-sdk/headless";
import { type CommentThread, readComments } from "./comments.ts";
import type { Drawing } from "./drawing.ts";
import { type HeaderSide, headerIn, headerStyle } from "./header-place.ts";
import { type Looks, readLooks } from "./looks.ts";
import { facesPages, type MultiplePages, readMultiplePages } from "./multiple-pages.ts";
import { type Notes, readNotes } from "./notes.ts";
import { findPart, type OfficePackage, readPart, relatedPart, relationshipsOf } from "./package.ts";
import { isOn } from "./properties.ts";
import { readSections, type Section } from "./sections.ts";
import { settingsOf } from "./settings.ts";
import { type ParagraphBlock, paragraphsWithin, readStory, type Story } from "./stories.ts";
import { pointsFromTwips } from "./units.ts";
import { element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** A section with the headers and footers of the kinds its pages use, those it takes from the one before among them. One that the file has none of is blank. */
export interface OpenSection extends Section {
	readonly shown: {
		readonly header: Readonly<Partial<Record<PressHeaderKind, Story>>>;
		readonly footer: Readonly<Partial<Record<PressHeaderKind, Story>>>;
	};
}

/** An object where it is anchored in the text. */
export interface AnchoredDrawing {
	readonly drawing: Drawing;
	/** Its w:drawing. */
	readonly element: XmlElement;
	readonly paragraph: ParagraphBlock;
	/** The offset of its character in line, or of its anchor. */
	readonly offset: number;
	/** The text of the object, and of those inside it that hold one, by their names. */
	readonly stories: ReadonlyMap<string, Story>;
}

/** What an open package holds, read as a document. */
export interface OpenDocument {
	readonly pack: OfficePackage;
	/** The path of its main part. */
	readonly main: string;
	readonly looks: Looks;
	readonly body: Story;
	readonly sections: readonly OpenSection[];
	/** Whether even pages have headers and footers of their own. */
	readonly evenDiffers: boolean;
	/** Whether mirror margins are set. */
	readonly mirrorMargins: boolean;
	/** How its pages go together. */
	readonly multiplePages: MultiplePages;
	/** Whether a section's left margin is the inside one of facing pages and its right the outside one. */
	readonly facesPages: boolean;
	/** Whether the gutter is above the top margin of the pages, and not at their left or inside. */
	readonly isGutterAtTop: boolean;
	/** The footnotes and endnotes whose marks stand in the body. */
	readonly notes: Notes;
	/** The comments, in the order of the text they are on. */
	readonly comments: readonly CommentThread[];
	/** Every text but the cells', the body first, as the state lists them. */
	readonly stories: readonly Story[];
	/** How far apart the default tab stops are, in points. */
	readonly defaultTab: number;
	/** The character between whole numbers and decimals in its numbers. */
	readonly decimalSymbol: string;
	/** The objects of every text, in the order of the text. */
	readonly drawings: readonly AnchoredDrawing[];
	/** The paragraphs left out before the body of a part of a document, whose lists go on in it. */
	readonly before?: readonly ParagraphBlock[];
}

/** How far apart the default tab stops are when the settings do not tell, in points. */
const USUAL_TAB = 36;

const HEADER_KINDS: readonly PressHeaderKind[] = ["primary", "first", "even"];

/** How deep texts may be inside one another, as a text box in a cell of a text box is. */
const MOST_NESTED = 12;

type Shown = Partial<Record<PressHeaderKind, Story>>;

function blankRoot(side: HeaderSide): XmlElement {
	const style = element("w:pStyle", { "w:val": headerStyle(side) });
	return element("w:hdr", {}, [element("w:p", {}, [element("w:pPr", {}, [style])])]);
}

const BLANK_ROOTS = { header: blankRoot("header"), footer: blankRoot("footer") };

/** A header or footer that the file has none of: one empty paragraph, in no part. */
function blankStory(side: HeaderSide): Story {
	const plain = { where: null, part: "", tableStyle: undefined, automatic: undefined };
	return readStory({ ...plain, trail: [BLANK_ROOTS[side]], blankStyle: headerStyle(side) });
}

/** Whether a header or footer is one that the file has none of, for which pages keep no room. */
export function isBlank({ part }: Story): boolean {
	return part === "";
}

/** Reads the headers and footers of the sections, each taking what it lacks from the one before. */
class SectionReader {
	private readonly pack: OfficePackage;
	private readonly targets: ReadonlyMap<string, string>;
	private readonly evenDiffers: boolean;

	constructor(pack: OfficePackage, main: string, evenDiffers: boolean) {
		this.pack = pack;
		this.targets = new Map(relationshipsOf(pack, main).map(({ id, target }) => [id, target]));
		this.evenDiffers = evenDiffers;
	}

	read(sections: readonly Section[]): OpenSection[] {
		let before: { header: Shown; footer: Shown } = { header: {}, footer: {} };
		return sections.map((section, index) => {
			const number = index + 1;
			before = {
				header: { ...before.header, ...this.own(section, "header") },
				footer: { ...before.footer, ...this.own(section, "footer") },
			};
			const shown = {
				header: this.used(before.header, section, { side: "header", number }),
				footer: this.used(before.footer, section, { side: "footer", number }),
			};
			return { ...section, shown };
		});
	}

	private own(section: Section, side: HeaderSide): Shown {
		const ids = side === "header" ? section.headers : section.footers;
		return Object.fromEntries(
			Object.entries(ids).flatMap(([kind, id]) => {
				const part = this.targets.get(id);
				const root = part === undefined ? undefined : findPart(this.pack, part);
				if (part === undefined || root === undefined) return [];
				const plain = { tableStyle: undefined, automatic: undefined };
				return [[kind, readStory({ where: null, part, trail: [root], ...plain })]];
			}),
		);
	}

	/** The kinds a section uses, each named as that section's. */
	private used(
		all: Shown,
		section: Section,
		{ side, number }: { side: HeaderSide; number: number },
	): Shown {
		const on = { primary: true, first: section.firstDiffers, even: this.evenDiffers };
		return Object.fromEntries(
			HEADER_KINDS.flatMap((kind) => {
				if (!on[kind]) return [];
				const where = headerIn({ side, kind, section: number });
				return [[kind, readStory({ ...(all[kind] ?? blankStory(side)), where })]];
			}),
		);
	}
}

function textsOf(drawing: Drawing, story: Story, trail: Story["trail"]): [string, Story][] {
	const own = drawing.text;
	const inside = drawing.children.flatMap((child) => textsOf(child, story, trail));
	if (own === undefined) return inside;
	const text = readStory({
		where: { object: drawing.name },
		part: story.part,
		trail: [...trail, ...own.trail],
		tableStyle: undefined,
		automatic: own.automatic,
	});
	return [[drawing.name, text], ...inside];
}

/** The elements from `from` down to `to`, without either; empty when `to` is not in `from`. */
function pathTo(from: Story["trail"][number], to: Story["trail"][number]): Story["trail"] {
	for (const child of from.children) {
		if (typeof child === "string") continue;
		if (child === to) return [];
		const below = pathTo(child, to);
		if (below.length > 0 || child.children.includes(to)) return [child, ...below];
	}
	return [];
}

/** An object with names that no other object of the document has, its children's too. */
function withOwnNames(drawing: Drawing, taken: Set<string>): Drawing {
	let name = drawing.name;
	for (let number = 2; taken.has(name); number += 1) name = `${drawing.name} (${number})`;
	taken.add(name);
	const children = drawing.children.map((child) => withOwnNames(child, taken));
	return { ...drawing, name, children };
}

/** The objects anchored in a text and in the texts of those objects. */
function drawingsIn(story: Story, looks: Looks, taken: Set<string>, depth = 0): AnchoredDrawing[] {
	if (depth > MOST_NESTED) return [];
	return paragraphsWithin(story).flatMap((paragraph) =>
		looks.paragraph(paragraph).pieces.flatMap((piece) => {
			if (piece.element.name !== "w:drawing") return [];
			const { story: around, element } = paragraph;
			const read = looks.drawing(piece.element, around.part);
			if (read === undefined) return [];
			const drawing = withOwnNames(read, taken);
			const holder = [...holdersOf(paragraph), element, ...pathTo(element, piece.element)];
			const stories = new Map(textsOf(drawing, around, holder));
			const inside = [...stories.values()].flatMap((each) =>
				drawingsIn(each, looks, taken, depth + 1),
			);
			const anchored = { drawing, element: piece.element, paragraph, offset: piece.start, stories };
			return [anchored, ...inside];
		}),
	);
}

/** The elements from a part's root down to the one that holds a paragraph. */
function holdersOf({ element, story }: ParagraphBlock): Story["trail"] {
	const root = story.trail.at(-1);
	if (root === undefined || root.children.includes(element)) return story.trail;
	return [...story.trail, ...pathTo(root, element)];
}

/** How far apart the settings put the default tab stops. */
function readDefaultTab(settings: XmlElement | undefined): number {
	const twips = numberAttribute(findChild(settings, "w:defaultTabStop"), "w:val", 0);
	return twips > 0 ? pointsFromTwips(twips) : USUAL_TAB;
}

function readDocument(pack: OfficePackage): OpenDocument {
	const main = relatedPart(pack, "", "officeDocument") ?? "";
	const root = readPart(pack, main);
	const holder = findChild(root, "w:body");
	if (root.name !== "w:document" || holder === undefined) throw new Error("It is no document");
	const looks = readLooks(pack, main);
	const plain = { tableStyle: undefined, automatic: undefined };
	const body = readStory({ where: null, part: main, trail: [root, holder], ...plain });
	const settings = settingsOf(pack, main);
	const evenDiffers = isOn(findChild(settings, "w:evenAndOddHeaders"));
	const reader = new SectionReader(pack, main, evenDiffers);
	const multiplePages = readMultiplePages(settings);
	const isFacing = facesPages(multiplePages);
	const isGutterAtTop = !isFacing && isOn(findChild(settings, "w:gutterAtTop"));
	const sections = reader.read(readSections(holder, body.paragraphs, isGutterAtTop));
	const outside = sections.flatMap(({ shown }) => [
		...Object.values(shown.header),
		...Object.values(shown.footer),
	]);
	const filled = outside.filter((story) => !isBlank(story));
	const parts = filled.filter(
		(one, at) => filled.findIndex((each) => each.part === one.part) === at,
	);
	const notes = readNotes(pack, main, body);
	const noted = [...notes.footnote, ...notes.endnote].map(({ story }) => story);
	const names = new Set<string>();
	const drawings = [body, ...parts, ...noted].flatMap((story) => drawingsIn(story, looks, names));
	const texts = drawings.flatMap(({ stories }) => [...stories.values()]);
	const comments = readComments({ pack, main }, [body, ...texts, ...parts, ...noted], drawings);
	const remarks = comments.map(({ story }) => story);
	const stories = [body, ...outside, ...noted, ...texts, ...remarks];
	const defaultTab = readDefaultTab(settings);
	const mirrorMargins = isOn(findChild(settings, "w:mirrorMargins"));
	const decimalSymbol = findChild(settings, "w:decimalSymbol")?.attributes["w:val"] || ".";
	const own = { pack, main, looks, body, sections, notes, comments, stories, defaultTab, drawings };
	const paging = { multiplePages, facesPages: isFacing, isGutterAtTop };
	return { ...own, ...paging, evenDiffers, mirrorMargins, decimalSymbol };
}

const documents = new WeakMap<OfficePackage, OpenDocument>();

/** Reads a package as a document. Throws when it is none. */
export function openDocument(pack: OfficePackage): OpenDocument {
	const known = documents.get(pack);
	if (known !== undefined) return known;
	const read = readDocument(pack);
	documents.set(pack, read);
	return read;
}
