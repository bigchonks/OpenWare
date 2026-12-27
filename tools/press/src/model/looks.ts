import type { PressColour } from "@openware/tool-sdk/headless";
import { type Drawing, readDrawing } from "./drawing.ts";
import type { DrawingContext } from "./drawing-colour.ts";
import { type DropCap, dropCapOf } from "./drop-cap.ts";
import { type Inline, type Piece, readInline } from "./inline.ts";
import { type Lists, readLists } from "./numbering.ts";
import { type OfficePackage, readPart, relatedPart, relationshipsOf } from "./package.ts";
import { type ParagraphFrame, readParagraphFrame } from "./paragraph-frame.ts";
import { type ParagraphLook, readParagraphLook } from "./paragraph-look.ts";
import { type Properties, propertiesOf } from "./properties.ts";
import { readShading } from "./shading.ts";
import type { ParagraphBlock, Story } from "./stories.ts";
import { readStyles, type StyleSheet } from "./styles.ts";
import { readTextLook, type TextLook } from "./text-look.ts";
import { readTheme, type Theme } from "./theme.ts";
import { findChild, type XmlElement } from "./xml.ts";

/** A piece of a paragraph's text with how it looks. */
export interface LookedPiece extends Piece {
	readonly look: TextLook;
	/** The name of its character style, or null. */
	readonly style: string | null;
}

/** A paragraph as its styles, its list and its own formatting make it look. */
export interface ParagraphData {
	readonly inline: Inline;
	readonly look: ParagraphLook;
	/** Its borders and shading, or undefined for one without any. */
	readonly frame: ParagraphFrame | undefined;
	/** The id of its style. */
	readonly styleId: string | undefined;
	readonly style: string;
	readonly pieces: readonly LookedPiece[];
	/** The large letters it starts with, which only the paragraphs of the body itself have. */
	readonly dropCap: DropCap | undefined;
	/** How its mark looks, and so text typed into it while it is empty. */
	readonly mark: TextLook;
	readonly list: { readonly list: string; readonly level: number } | undefined;
	/** How its bullet or number looks. */
	readonly label: TextLook;
}

/** What gives a document's text its look. */
export interface Looks {
	readonly theme: Theme;
	readonly styles: StyleSheet;
	readonly lists: Lists;
	/** How a paragraph looks. */
	paragraph(block: ParagraphBlock): ParagraphData;
	/** How text with the character properties `own` looks in a paragraph. */
	textIn(block: ParagraphBlock, own: Properties): TextLook;
	/** The paragraph properties that would be in force on a paragraph if its own were `own`. */
	propertiesIn(block: ParagraphBlock, own: Properties): Properties;
	/** The object a w:drawing of the part at `part` holds. */
	drawing(element: XmlElement, part: string): Drawing | undefined;
}

/** The paths of the pictures that a part shows, by the ids of its relationships. */
function imagesOf(pack: OfficePackage, part: string | undefined): ReadonlyMap<string, string> {
	const relationships = part === undefined ? [] : relationshipsOf(pack, part);
	return new Map(
		relationships.flatMap(({ kind, id, target }) => (kind === "image" ? [[id, target]] : [])),
	);
}

/** The scheme colours that the names in drawings stand for, unless the settings say otherwise. */
const COLOUR_MAP: Readonly<Record<string, string>> = {
	bg1: "lt1",
	tx1: "dk1",
	bg2: "lt2",
	tx2: "dk2",
};

const EMPTY_THEME: XmlElement = { name: "a:theme", attributes: {}, children: [] };

class DocumentLooks implements Looks {
	readonly theme: Theme;
	readonly styles: StyleSheet;
	readonly lists: Lists;
	private readonly pack: OfficePackage;
	private readonly paragraphs = new Map<string, WeakMap<XmlElement, ParagraphData>>();
	private readonly drawings = new WeakMap<XmlElement, Drawing | undefined>();
	private readonly contexts = new Map<string, DrawingContext>();

	constructor(pack: OfficePackage, parts: Parts) {
		const read = (path: string | undefined) =>
			path === undefined ? undefined : readPart(pack, path);
		this.pack = pack;
		this.theme = readTheme(read(parts.theme) ?? EMPTY_THEME);
		this.styles = readStyles(read(parts.styles));
		this.lists = readLists(read(parts.numbering), imagesOf(pack, parts.numbering));
	}

	paragraph(block: ParagraphBlock): ParagraphData {
		const { tableStyle, automatic } = block.story;
		const parts = this.styles.partsOf(tableStyle).map(({ name }) => name);
		const key = `${tableStyle?.id} ${parts} ${automatic?.hex} ${this.cellFill(block.story)}`;
		const known = this.paragraphs.get(key) ?? new WeakMap<XmlElement, ParagraphData>();
		this.paragraphs.set(key, known);
		const data = known.get(block.element) ?? this.readParagraph(block);
		known.set(block.element, data);
		return data;
	}

	textIn(block: ParagraphBlock, own: Properties): TextLook {
		const { styleId, frame } = this.paragraph(block);
		return this.textLook(own, { styleId, frame, story: block.story });
	}

	propertiesIn({ story }: ParagraphBlock, own: Properties): Properties {
		return this.paragraphProperties(own, story).properties;
	}

	drawing(element: XmlElement, part: string): Drawing | undefined {
		if (!this.drawings.has(element)) {
			this.drawings.set(element, readDrawing(element, this.contextOf(part)));
		}
		return this.drawings.get(element);
	}

	private contextOf(part: string): DrawingContext {
		const known = this.contexts.get(part);
		if (known !== undefined) return known;
		const relationships = Map.groupBy(relationshipsOf(this.pack, part), ({ kind }) => kind);
		const targets = (kind: string) =>
			new Map((relationships.get(kind) ?? []).map(({ id, target }) => [id, target]));
		const context = {
			theme: this.theme,
			map: COLOUR_MAP,
			images: targets("image"),
			links: targets("hyperlink"),
		};
		this.contexts.set(part, context);
		return context;
	}

	private readParagraph({ element, story }: ParagraphBlock): ParagraphData {
		const own = propertiesOf(findChild(element, "w:pPr"));
		const styleId = own.get("w:pStyle")?.attributes["w:val"] ?? this.styles.paragraphDefault;
		const { list, properties } = this.paragraphProperties(own, story);
		const inline = readInline(element);
		const frame = readParagraphFrame(properties, this.theme);
		const text = (each: Properties) => this.textLook(each, { styleId, frame, story });
		const ofRun = new Map<XmlElement | undefined, TextLook>();
		const pieces = inline.pieces.map((piece): LookedPiece => {
			const run = propertiesOf(findChild(piece.run, "w:rPr"));
			const look = ofRun.get(piece.run) ?? text(run);
			ofRun.set(piece.run, look);
			const style = this.styles.nameOf(run.get("w:rStyle")?.attributes["w:val"]) ?? null;
			return { ...piece, look, style };
		});
		const mark = propertiesOf(own.get("w:rPr"));
		const label = list === undefined ? undefined : this.lists.levelAt(list)?.label;
		return {
			inline,
			look: readParagraphLook(properties),
			frame,
			styleId,
			style:
				this.styles.nameOf(styleId) ??
				story.blankStyle ??
				this.styles.nameOf(this.styles.paragraphDefault) ??
				"Normal",
			pieces,
			dropCap: story.where === null ? dropCapOf(element) : undefined,
			mark: text(mark),
			list,
			label: text(new Map([...mark, ...(label ?? [])])),
		};
	}

	private paragraphProperties(own: Properties, { tableStyle }: Story) {
		const styled = this.styles.paragraph(own, {
			table: tableStyle,
			level: propertiesOf(undefined),
		});
		const list = this.lists.placeIn(styled, own.get("w:pStyle")?.attributes["w:val"]);
		const level = list === undefined ? undefined : this.lists.levelAt(list)?.paragraph;
		if (level === undefined) return { list, properties: styled };
		return { list, properties: this.styles.paragraph(own, { table: tableStyle, level }) };
	}

	/** The colour of the shading of the cell that a text is in, its own or its table's style's, or null outside tables and for a cell with none. */
	private cellFill({ trail, tableStyle }: Story): string | null {
		const holder = trail.at(-1);
		if (holder?.name !== "w:tc") return null;
		const own = findChild(holder, "w:tcPr/w:shd");
		const shading = own ?? this.styles.cell(tableStyle, "w:tcPr").get("w:shd");
		return readShading(shading, this.theme)?.hex ?? null;
	}

	private textLook(own: Properties, { styleId, frame, story }: TextPlace): TextLook {
		const behind = frame?.shading?.hex ?? this.cellFill(story);
		const properties = this.styles.text(own, { table: story.tableStyle, style: styleId });
		const look = readTextLook(properties, this.theme, behind);
		const isAutomatic = look.colour.theme === "Automatic" && behind === null;
		return isAutomatic && story.automatic !== undefined
			? { ...look, colour: automaticColour(story.automatic) }
			: look;
	}
}

/** The paragraph that text is in, as far as it gives the text its look. */
interface TextPlace {
	readonly styleId: string | undefined;
	readonly frame: ParagraphFrame | undefined;
	readonly story: Story;
}

function automaticColour({ hex, theme }: PressColour): PressColour {
	return { hex, theme };
}

interface Parts {
	readonly styles: string | undefined;
	readonly numbering: string | undefined;
	readonly theme: string | undefined;
}

/** The looks read last: most changes to a document leave its styles, lists and theme as they are. */
let last: { readonly key: readonly unknown[]; readonly looks: Looks } | undefined;

/** Reads what gives the text of the document whose main part is at `main` its look. */
export function readLooks(pack: OfficePackage, main: string): Looks {
	const parts: Parts = {
		styles: relatedPart(pack, main, "styles"),
		numbering: relatedPart(pack, main, "numbering"),
		theme: relatedPart(pack, main, "theme"),
	};
	const relations = [...pack.parts].flatMap(([path, part]) =>
		path.endsWith(".rels") ? [part] : [],
	);
	const read = Object.values(parts).map((path) => pack.parts.get(path ?? ""));
	const key = [main, ...read, ...relations];
	const same = last?.key.length === key.length && last.key.every((each, at) => each === key[at]);
	if (last !== undefined && same) return last.looks;
	last = { key, looks: new DocumentLooks(pack, parts) };
	return last.looks;
}
