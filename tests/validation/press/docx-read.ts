import type { PressIn, PressRange } from "../../../packages/tool-sdk/src/headless/index.ts";
import { type OoxmlPackage, openPackage } from "../../harness/office/package.ts";
import { type OfficeTheme, readTheme } from "../../harness/office/theme.ts";
import { find, findAll, numberAt, textIn, type XmlElement } from "../../harness/office/xml.ts";
import type { DocxObject } from "./docx-drawing.ts";
import { type Numbering, readNumbering } from "./docx-numbering.ts";
import { type DocxStyle, isOn, readStyles } from "./docx-styles.ts";
import {
	type CommentRanges,
	type DocxBlock,
	type DocxBookmark,
	type DocxChange,
	type DocxField,
	type DocxLink,
	type DocxParagraph,
	type DocxText,
	type Shared,
	TextReader,
} from "./docx-text.ts";

// A saved document read as the spec's criteria read it: an Office Open XML package with a summary
// of its text, styles, lists, sections, notes, comments, changes, fields and drawings, in the
// words of the state wherever both say the same. It reads any .docx or .dotx, and throws on a
// package that is not well formed.

export type HeaderKind = "primary" | "first" | "even";

export interface DocxSection {
	/** The first and last body paragraphs in it, from 1. */
	readonly first: number;
	readonly last: number;
	/** w:type, nextPage without one. */
	readonly type: string;
	/** Points. */
	readonly width: number;
	readonly height: number;
	readonly orientation: "portrait" | "landscape";
	/** w:pgMar in points, the header's and footer's distances and the gutter among them. */
	readonly margins: Readonly<
		Record<"top" | "bottom" | "left" | "right" | "header" | "footer" | "gutter", number>
	>;
	/** w:cols' w:num, 1 without one. */
	readonly columns: number;
	/** w:titlePg. */
	readonly firstPageDiffers: boolean;
	/** The headers and footers it refers to itself; one it lacks is linked to the section before (docx.texts resolves that). */
	readonly headers: Partial<Record<HeaderKind, DocxText>>;
	readonly footers: Partial<Record<HeaderKind, DocxText>>;
	readonly xml: XmlElement;
}

export interface DocxComment extends PressRange {
	/** From 1, in the order of the places the comments are on; a reply has none of its own. */
	readonly number: number;
	readonly author: string;
	readonly initials: string;
	readonly date: string;
	/** Its paragraphs joined by "\n". */
	readonly text: string;
	/** The text it is on. */
	readonly on: string;
	/** w15:done in word/commentsExtended.xml. */
	readonly resolved: boolean;
	readonly replies: readonly {
		readonly author: string;
		readonly date: string;
		readonly text: string;
	}[];
	readonly xml: XmlElement;
}

export interface DocxNote {
	/** The w:id its reference names; the separators are left out. */
	readonly id: string;
	/** Its text without the mark and the space or tab after it, paragraphs joined by "\n". */
	readonly text: string;
	readonly xml: XmlElement;
}

export interface Docx extends OoxmlPackage {
	/** The main part's path, word/document.xml as a rule, its content type and its root. */
	readonly main: string;
	readonly mainType: string;
	readonly document: XmlElement;
	readonly theme: OfficeTheme | null;
	/** The body's paragraphs and tables, those in block content controls included. */
	readonly body: readonly DocxBlock[];
	/** Headers, footers, footnotes, endnotes, object texts and comments, addressed as state().texts' are; footnotes and endnotes in the order of their marks. */
	readonly texts: readonly DocxText[];
	readonly sections: readonly DocxSection[];
	readonly styles: readonly DocxStyle[];
	readonly numbering: Numbering;
	readonly footnotes: readonly DocxNote[];
	readonly endnotes: readonly DocxNote[];
	readonly comments: readonly DocxComment[];
	/** Tracked changes, fields and links in the order of the text, the body's first; bookmarks in the order they end. */
	readonly changes: readonly DocxChange[];
	readonly fields: readonly DocxField[];
	readonly links: readonly DocxLink[];
	readonly bookmarks: readonly (DocxBookmark & { readonly text: string })[];
	/** Its drawings in the order of the text, the body's first; those in a group are in its children. */
	readonly objects: readonly DocxObject[];
	/** word/settings.xml's root. */
	readonly settings: XmlElement | undefined;
	/** docProps/core.xml's elements by name, such as dc:title and dc:creator, and docProps/app.xml's, such as Company. */
	readonly properties: Readonly<Record<string, string>>;
	/** docProps/custom.xml's properties by name, such as _MarkAsFinal. */
	readonly customProperties: Readonly<Record<string, string>>;
}

const KINDS: Record<string, HeaderKind> = { default: "primary", first: "first", even: "even" };

function readSection(shared: Shared, main: string, index: number): DocxSection {
	const { xml, last } = shared.sections[index] as Shared["sections"][number];
	const [size, margins] = [find(xml, "w:pgSz"), find(xml, "w:pgMar")];
	const points = (element: XmlElement | undefined, name: string) =>
		(numberAt(element, `w:${name}`) ?? 0) / 20;
	const margin = (name: string) => points(margins, name);
	const referred = (what: "header" | "footer") =>
		Object.fromEntries(
			findAll(xml, `w:${what}Reference`).map((reference) => {
				const kind = KINDS[reference.attributes["w:type"] ?? "default"] ?? "primary";
				const part = shared.pack.related(main, reference.attributes["r:id"] ?? "") ?? "";
				const place = { [what]: kind, section: index + 1 } as unknown as PressIn;
				return [kind, new TextReader(shared, part).read(shared.pack.xml(part), place)];
			}),
		);
	return {
		first: (shared.sections[index - 1]?.last ?? 0) + 1,
		last,
		type: find(xml, "w:type")?.attributes["w:val"] ?? "nextPage",
		width: points(size, "w"),
		height: points(size, "h"),
		orientation: size?.attributes["w:orient"] === "landscape" ? "landscape" : "portrait",
		margins: {
			top: margin("top"),
			bottom: margin("bottom"),
			left: margin("left"),
			right: margin("right"),
			header: margin("header"),
			footer: margin("footer"),
			gutter: margin("gutter"),
		},
		columns: numberAt(find(xml, "w:cols"), "w:num") ?? 1,
		firstPageDiffers: isOn(find(xml, "w:titlePg")),
		headers: referred("header"),
		footers: referred("footer"),
		xml,
	};
}

/** The headers and footers of each section, a linked one as the text it shows. */
function headerTexts(sections: readonly DocxSection[]): DocxText[] {
	return sections.flatMap((_, index) =>
		(["headers", "footers"] as const).flatMap((what) =>
			(["primary", "first", "even"] as const).flatMap((kind): DocxText[] => {
				const own = sections
					.slice(0, index + 1)
					.map((section) => section[what][kind])
					.findLast((text) => text !== undefined);
				const place = { [what.slice(0, -1)]: kind, section: index + 1 } as unknown as PressIn;
				return own === undefined ? [] : [{ ...own, in: place }];
			}),
		),
	);
}

/** The text of the paragraphs of `blocks`, tables' left out, joined by "\n". */
function plain(blocks: readonly DocxBlock[]): string {
	return blocks
		.filter((block): block is DocxParagraph => block.kind === "paragraph")
		.map((paragraph) => paragraph.text)
		.join("\n");
}

/** The notes of word/footnotes.xml or word/endnotes.xml in the order `document` refers to them. */
function readNotes(shared: Shared, main: string, kind: "footnote" | "endnote") {
	const part = shared.pack.related(main, `${kind}s`);
	if (part === undefined) return { notes: [], texts: [] };
	const written = findAll(shared.pack.xml(part), `w:${kind}`);
	const order = referencesIn(shared.pack.xml(main), `w:${kind}Reference`);
	const found = order.flatMap((id) => written.find((note) => note.attributes["w:id"] === id) ?? []);
	const texts = found.map((note, index) =>
		new TextReader(shared, part).read(note, { [kind]: index + 1 } as unknown as PressIn),
	);
	const notes = found.map(
		(xml, index): DocxNote => ({
			id: order[index] ?? "",
			text: plain(texts[index]?.blocks ?? []).replace(/^\uFFFC?[ \t]?/, ""),
			xml,
		}),
	);
	return { notes, texts };
}

/** The w:ids of the elements named `name` in the order of the text, an mc:Fallback's left out. */
function referencesIn(element: XmlElement, name: string): string[] {
	if (element.name === name) return [element.attributes["w:id"] ?? ""];
	if (element.name === "mc:Fallback") return [];
	return element.children.flatMap((child) => referencesIn(child, name));
}

interface Extended {
	readonly done: boolean;
	readonly parent: string | undefined;
}

/** word/commentsExtended.xml's entries by their w15:paraId. */
function readExtended(shared: Shared, main: string): Map<string, Extended> {
	const part = shared.pack.related(main, "commentsExtended");
	const root = part === undefined ? undefined : shared.pack.xml(part);
	return new Map(
		findAll(root, "w15:commentEx").map((entry) => [
			entry.attributes["w15:paraId"] ?? "",
			{
				done: ["1", "true"].includes(entry.attributes["w15:done"] ?? ""),
				parent: entry.attributes["w15:paraIdParent"],
			},
		]),
	);
}

const NOWHERE: PressRange = { in: null, paragraph: 0, start: 0, to: 0, end: 0 };

function readComments(shared: Shared, main: string) {
	const part = shared.pack.related(main, "comments");
	if (part === undefined) return { comments: [], texts: [] };
	const extended = readExtended(shared, main);
	const read = findAll(shared.pack.xml(part), "w:comment").map((xml) => {
		const text = new TextReader(shared, part).read(xml, { comment: 0 });
		const ids = findAll(xml, "w:p").map((each) => each.attributes["w14:paraId"] ?? "");
		const entry = ids.map((id) => extended.get(id)).find((each) => each !== undefined);
		return { xml, text, ids, entry, plain: plain(text.blocks), id: xml.attributes["w:id"] ?? "" };
	});
	const about = (each: (typeof read)[number]) => ({
		author: each.xml.attributes["w:author"] ?? "",
		date: each.xml.attributes["w:date"] ?? "",
		text: each.plain,
	});
	const anchors = [...shared.comments.keys()];
	const place = (id: string) => (anchors.includes(id) ? anchors.indexOf(id) : anchors.length);
	const threads = read
		.filter((each) => each.entry?.parent === undefined)
		.sort((one, other) => place(one.id) - place(other.id));
	const comments = threads.map(
		(each, index): Omit<DocxComment, "on"> => ({
			...about(each),
			...(shared.comments.get(each.id) ?? NOWHERE),
			number: index + 1,
			initials: each.xml.attributes["w:initials"] ?? "",
			resolved: each.entry?.done ?? false,
			replies: read
				.filter(
					(reply) => reply.entry?.parent !== undefined && each.ids.includes(reply.entry.parent),
				)
				.map(about),
			xml: each.xml,
		}),
	);
	const texts = threads.map(
		(each, index): DocxText => ({ ...each.text, in: { comment: index + 1 } }),
	);
	return { comments, texts };
}

function readProperties(pack: OoxmlPackage, path: string): Record<string, string> {
	if (!pack.has(path)) return {};
	return Object.fromEntries(
		pack
			.xml(path)
			.children.map((child) => [child.attributes.name ?? child.name, textIn(child).trim()]),
	);
}

/** The text a range takes from the texts read, paragraphs joined by "\n". */
function textOfRange(texts: readonly DocxText[], range: PressRange): string {
	const key = JSON.stringify(range.in);
	const blocks = texts.find((text) => JSON.stringify(text.in) === key)?.blocks ?? [];
	const paragraphs = blocks.filter((block) => block.kind === "paragraph");
	return paragraphs
		.slice(range.paragraph - 1, range.to)
		.map((paragraph, index) => {
			const last = range.paragraph + index === range.to;
			return paragraph.text.slice(index === 0 ? range.start : 0, last ? range.end : undefined);
		})
		.join("\n");
}

function cellTexts(text: DocxText): DocxText[] {
	const tables = text.blocks.filter((block) => block.kind === "table");
	return tables.flatMap((table, at) =>
		table.rows.flatMap((row, index) =>
			row.cells.flatMap((cell, column) => {
				const place = { table: at + 1, row: index + 1, column: column + 1 };
				const inside = text.in === null ? place : { ...place, in: text.in };
				const own: DocxText = { in: inside, blocks: cell.blocks, xml: cell.xml };
				return [own, ...cellTexts(own)];
			}),
		),
	);
}

/** Reads the body first, so that the order of what stands in the text starts with it. */
function readShared(pack: OoxmlPackage, main: string) {
	const part = (type: string) => {
		const path = pack.related(main, type);
		return path === undefined ? undefined : pack.xml(path);
	};
	const themePart = pack.related(main, "theme");
	const theme = themePart === undefined ? null : readTheme(pack, themePart);
	const comments: CommentRanges = new Map();
	const shared: Shared = {
		...{ pack, theme, comments },
		styles: readStyles(part("styles"), theme),
		numbering: readNumbering(part("numbering")),
		...{ changes: [], fields: [], bookmarks: [], links: [], objects: [], objectTexts: [] },
		sections: [],
	};
	const content = find(pack.xml(main), "w:body");
	if (content === undefined) throw new Error(`${main} has no w:body`);
	const body = new TextReader(shared, main).read(content, null);
	const last = body.blocks.filter((block) => block.kind === "paragraph").length;
	const final = find(content, "w:sectPr");
	shared.sections.push({
		xml: final ?? { name: "w:sectPr", attributes: {}, children: [], text: "" },
		last,
	});
	return { shared, body, settings: part("settings") };
}

/** A document or template read from its bytes or from a saved file. */
export function readDocx(file: Uint8Array | { readonly bytes: Uint8Array }): Docx {
	const pack = openPackage(file instanceof Uint8Array ? file : file.bytes);
	const main = pack.related("", "officeDocument");
	if (main === undefined)
		throw new Error("The package has no main part (officeDocument relationship)");
	const { shared, body, settings } = readShared(pack, main);
	const sections = shared.sections.map((_, index) => readSection(shared, main, index));
	const footnotes = readNotes(shared, main, "footnote");
	const endnotes = readNotes(shared, main, "endnote");
	const comments = readComments(shared, main);
	const texts = [
		...headerTexts(sections),
		...footnotes.texts,
		...endnotes.texts,
		...shared.objectTexts,
		...comments.texts,
	];
	const all = [body, ...texts].flatMap((text) => [text, ...cellTexts(text)]);
	return {
		...pack,
		main,
		mainType: pack.contentType(main) ?? "",
		document: pack.xml(main),
		theme: shared.theme,
		body: body.blocks,
		texts,
		sections,
		styles: shared.styles.styles,
		numbering: shared.numbering,
		footnotes: footnotes.notes,
		endnotes: endnotes.notes,
		comments: comments.comments.map((each) => ({ ...each, on: textOfRange(all, each) })),
		changes: shared.changes,
		fields: shared.fields,
		links: shared.links,
		bookmarks: shared.bookmarks.map((each) => ({ ...each, text: textOfRange(all, each) })),
		objects: shared.objects,
		settings,
		properties: {
			...readProperties(pack, "docProps/core.xml"),
			...readProperties(pack, "docProps/app.xml"),
		},
		customProperties: readProperties(pack, "docProps/custom.xml"),
	};
}

/** The style named as Press shows it, such as Heading 1; throws when the file has none of that name. */
export function styleNamed(docx: Docx, name: string): DocxStyle {
	const found = docx.styles.find((style) => style.name === name);
	if (found !== undefined) return found;
	throw new Error(
		`The file has no style named ${name}; it has ${docx.styles.map((style) => style.name).join(", ")}`,
	);
}

/** An element of word/settings.xml, such as w:trackRevisions, or undefined; isOn says whether a switch is on. */
export function setting(docx: Docx, name: string): XmlElement | undefined {
	return find(docx.settings, name);
}
