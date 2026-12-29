import { isOn, layered, type Properties, propertiesOf, toggled } from "./properties.ts";
import { type CellStyle, type StylePart, styleParts } from "./table-style-parts.ts";
import {
	booleanAttribute,
	childrenNamed,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

/** What the styles of a document give its paragraphs, text and tables. */
export interface StyleSheet {
	/** The name of the style with an id as Press shows it, or undefined when the document has none. */
	nameOf(id: string | undefined): string | undefined;
	/** The id of the style with a name as Press shows it. */
	idNamed(name: string): string | undefined;
	/** Every style, in the order of the file. */
	readonly entries: readonly StyleEntry[];
	/** The id of the style of paragraphs that name none. */
	readonly paragraphDefault: string | undefined;
	/** The id of the style that a paragraph after one in the style `id` gets. */
	nextOf(id: string | undefined): string | undefined;
	/** The paragraph properties in force on a paragraph whose own are `own`. */
	paragraph(own: Properties, around: ParagraphAround): Properties;
	/** The character properties in force on text whose own are `own`, in a paragraph of the style `style`. */
	text(own: Properties, around: TextAround): Properties;
	/** What a style sets of an element such as w:tblPr, in a table style whichever cell it is for. */
	table(id: string | undefined, part: string): Properties;
	/** The parts of its table's style that a cell shows, each over those before it. */
	partsOf(cell: CellStyle | undefined): readonly StylePart[];
	/** What a part of a table style, such as firstRow, sets of an element such as w:tcPr. */
	tablePart(id: string | undefined, name: string, part: string): Properties;
	/** What the style of its table sets of an element such as w:tcPr for a cell, all the parts that the cell shows together. */
	cell(cell: CellStyle | undefined, part: string): Properties;
}

/** What a style is, but for its formatting. */
export interface StyleEntry {
	readonly id: string;
	/** Its name as Press shows it. */
	readonly name: string;
	/** Its w:type, such as paragraph, character or table. */
	readonly type: string;
	/** The id of the character style that goes with a paragraph style, or the other way round. */
	readonly link: string | undefined;
	/** The id of the style it is based on. */
	readonly basedOn: string | undefined;
	/** The other names it goes by. */
	readonly aliases: readonly string[];
	/** Whether what names no style of its type has it. */
	readonly isDefault: boolean;
	/** Whether the Styles gallery holds it. */
	readonly isQuick: boolean;
	/** Whether it is the user's own and no built-in one. */
	readonly isCustom: boolean;
	/** Whether formatting set on a whole paragraph in it changes the style instead. */
	readonly isAutomatic: boolean;
	/** Its place in lists of styles, the smaller first. */
	readonly priority: number;
	/** When lists show it. */
	readonly shown: "always" | "once used" | "never";
}

interface ParagraphAround {
	/** The style of the table it is in, and where in that it is. */
	readonly table: CellStyle | undefined;
	/** The paragraph properties of its list level. */
	readonly level: Properties;
}

interface TextAround {
	readonly table: CellStyle | undefined;
	/** The id of the paragraph's style. */
	readonly style: string | undefined;
}

/** How deep styles may be based on one another. */
const MOST_BASES = 20;

/** The most rows or columns that a band of a table style may have. */
const MOST_BAND = 1000;

const RENAMED: Readonly<Record<string, string>> = {
	"Grid Table Light": "Table Grid Light",
	"annotation text": "Comment Text",
	"annotation reference": "Comment Reference",
	"annotation subject": "Comment Subject",
	FollowedHyperlink: "Followed Hyperlink",
};

const SMALL_LETTERS =
	/^(heading|toc|index|toa|header|footer|caption|footnote|endnote|table of|page number|line number|envelope)\b/;

/** The names of the built-in table styles that come in colours. */
const COLOURED_TABLE = /^((?:Grid|List) Table [1-7](?: Light| Dark| Colorful)?)( Accent [1-6])?$/;

/** The name that Press shows for a table style that comes in colours. */
function shownTableName(style: string, accent: string): string {
	const spelt = style.replace("Colorful", "Colourful");
	return accent === "" ? spelt : `${spelt} -${accent}`;
}

/** A style's name as Press shows it: files hold some in small letters, such as heading 1. */
export function shownName(written: string): string {
	const renamed = RENAMED[written];
	if (renamed !== undefined) return renamed;
	const [, coloured, accent = ""] = COLOURED_TABLE.exec(written) ?? [];
	if (coloured !== undefined) return shownTableName(coloured, accent);
	if (!SMALL_LETTERS.test(written)) return written;
	return written
		.replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
		.replace(/^To([ca])\b/i, (_, letter: string) => `TO${letter.toUpperCase()}`)
		.replace(" Of ", " of ");
}

function childValue(style: XmlElement | undefined, name: string): string | undefined {
	return findChild(style, name)?.attributes["w:val"];
}

/** The place in lists of a style of the user's own that tells none: after the built-in ones. */
const CUSTOM_PRIORITY = 99;

function shownWhen(style: XmlElement): StyleEntry["shown"] {
	if (isOn(findChild(style, "w:unhideWhenUsed"))) return "once used";
	return isOn(findChild(style, "w:semiHidden")) ? "never" : "always";
}

function readAliases(style: XmlElement): string[] {
	const names = childValue(style, "w:aliases")?.split(",") ?? [];
	return names.map((name) => name.trim()).filter((name) => name !== "");
}

function readEntry(style: XmlElement): StyleEntry {
	const isCustom = booleanAttribute(style, "w:customStyle") ?? false;
	const usualPriority = isCustom ? CUSTOM_PRIORITY : 0;
	const written = childValue(style, "w:name") ?? "";
	return {
		id: style.attributes["w:styleId"] ?? "",
		name: isCustom ? written : shownName(written),
		type: style.attributes["w:type"] ?? "paragraph",
		link: childValue(style, "w:link"),
		basedOn: childValue(style, "w:basedOn"),
		aliases: readAliases(style),
		isDefault: booleanAttribute(style, "w:default") ?? false,
		isQuick: isOn(findChild(style, "w:qFormat")),
		isCustom,
		isAutomatic: isOn(findChild(style, "w:autoRedefine")),
		priority: numberAttribute(findChild(style, "w:uiPriority"), "w:val", usualPriority),
		shown: shownWhen(style),
	};
}

/** Finds an element that holds properties, such as a w:pPr, in a style. */
type PartFinder = (style: XmlElement) => XmlElement | undefined;

/** How many rows or columns a w:tblStyleRowBandSize or a w:tblStyleColBandSize gives a band. */
function bandSize(size: XmlElement | undefined): number {
	return Math.min(MOST_BAND, Math.max(1, Math.floor(numberAttribute(size, "w:val", 1))));
}

/** The styles of a document's styles part, those based on others followed as they are asked for. */
class WrittenStyles implements StyleSheet {
	readonly paragraphDefault: string | undefined;
	readonly entries: readonly StyleEntry[];
	private readonly written: ReadonlyMap<string, XmlElement>;
	private readonly names: ReadonlyMap<string, string>;
	private readonly chains = new Map<string, Properties>();
	private readonly paragraphBase: Properties;
	private readonly textBase: Properties;

	constructor(root: XmlElement | undefined) {
		const styles = childrenNamed(root, "w:style");
		const isDefault = (style: XmlElement) =>
			style.attributes["w:type"] === "paragraph" && booleanAttribute(style, "w:default");
		const defaults = findChild(root, "w:docDefaults");
		this.written = new Map(styles.map((style) => [style.attributes["w:styleId"] ?? "", style]));
		this.entries = [...this.written.values()].map(readEntry);
		this.names = new Map(this.entries.map(({ id, name }) => [id, name]));
		this.paragraphDefault = styles.find(isDefault)?.attributes["w:styleId"];
		this.paragraphBase = propertiesOf(findChild(defaults, "w:pPrDefault/w:pPr"));
		this.textBase = propertiesOf(findChild(defaults, "w:rPrDefault/w:rPr"));
	}

	nameOf(id: string | undefined): string | undefined {
		return this.names.get(id ?? "");
	}

	idNamed(name: string): string | undefined {
		return [...this.names].find(([, each]) => each === name)?.[0];
	}

	nextOf(id: string | undefined): string | undefined {
		const next = childValue(this.written.get(id ?? ""), "w:next");
		return next !== undefined && this.written.has(next) ? next : id;
	}

	paragraph(own: Properties, { table, level }: ParagraphAround): Properties {
		const id = own.get("w:pStyle")?.attributes["w:val"] ?? this.paragraphDefault;
		const styled = this.table(id, "w:pPr");
		const layers = own.has("w:numPr") ? [styled, level] : [level, styled];
		return layered(this.paragraphBase, this.cell(table, "w:pPr"), ...layers, own);
	}

	text(own: Properties, { table, style }: TextAround): Properties {
		const styled = this.table(style, "w:rPr");
		const around = layered(this.textBase, this.cell(table, "w:rPr"), styled);
		const character = this.table(own.get("w:rStyle")?.attributes["w:val"], "w:rPr");
		return layered(toggled(around, character), own);
	}

	table(id: string | undefined, part: string): Properties {
		return this.chain(`${part} ${id}`, id, (style) => findChild(style, part));
	}

	partsOf(cell: CellStyle | undefined): readonly StylePart[] {
		if (cell?.id === undefined || !this.written.has(cell.id)) return [];
		const own = this.table(cell.id, "w:tblPr");
		return styleParts(cell, {
			rows: bandSize(own.get("w:tblStyleRowBandSize")),
			columns: bandSize(own.get("w:tblStyleColBandSize")),
		});
	}

	tablePart(id: string | undefined, name: string, part: string): Properties {
		return this.chain(`${part} ${name} ${id}`, id, (style) => {
			const written = childrenNamed(style, "w:tblStylePr");
			const own = written.find(({ attributes }) => attributes["w:type"] === name);
			return findChild(own, part);
		});
	}

	cell(cell: CellStyle | undefined, part: string): Properties {
		const shown = this.partsOf(cell).map(({ name }) => this.tablePart(cell?.id, name, part));
		return layered(this.table(cell?.id, part), ...shown);
	}

	/** What a style and those it is based on set of the element that `find` finds in each, remembered by `key`. */
	private chain(key: string, id: string | undefined, find: PartFinder): Properties {
		const together = this.chains.get(key) ?? this.follow(id, find, 0);
		this.chains.set(key, together);
		return together;
	}

	private follow(id: string | undefined, find: PartFinder, depth: number): Properties {
		const style = this.written.get(id ?? "");
		if (style === undefined || depth > MOST_BASES) return propertiesOf(undefined);
		const base = this.follow(childValue(style, "w:basedOn"), find, depth + 1);
		return layered(base, propertiesOf(find(style)));
	}
}

/** Reads the root of a document's styles part; without one, styles set nothing. */
export function readStyles(root: XmlElement | undefined): StyleSheet {
	return new WrittenStyles(root);
}
