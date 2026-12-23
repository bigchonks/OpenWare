import { layered, type Properties, propertiesOf, toggled } from "./properties.ts";
import { booleanAttribute, childrenNamed, findChild, type XmlElement } from "./xml.ts";

/** What the styles of a document give its paragraphs, text and tables. */
export interface StyleSheet {
	/** The name of the style with an id as Press shows it, or undefined when the document has none. */
	nameOf(id: string | undefined): string | undefined;
	/** The id of the style with a name as Press shows it. */
	idNamed(name: string): string | undefined;
	/** The id of the style of paragraphs that name none. */
	readonly paragraphDefault: string | undefined;
	/** The id of the style that a paragraph after one in the style `id` gets. */
	nextOf(id: string | undefined): string | undefined;
	/** The paragraph properties in force on a paragraph whose own are `own`. */
	paragraph(own: Properties, around: ParagraphAround): Properties;
	/** The character properties in force on text whose own are `own`, in a paragraph of the style `style`. */
	text(own: Properties, around: TextAround): Properties;
	/** What a table style sets of an element such as w:tblPr. */
	table(id: string | undefined, part: string): Properties;
}

interface ParagraphAround {
	/** The id of the style of the table it is in. */
	readonly table: string | undefined;
	/** The paragraph properties of its list level. */
	readonly level: Properties;
}

interface TextAround {
	readonly table: string | undefined;
	/** The id of the paragraph's style. */
	readonly style: string | undefined;
}

/** How deep styles may be based on one another. */
const MOST_BASES = 20;

const RENAMED: Readonly<Record<string, string>> = {
	"annotation text": "Comment Text",
	"annotation reference": "Comment Reference",
	"annotation subject": "Comment Subject",
	FollowedHyperlink: "Followed Hyperlink",
};

const SMALL_LETTERS =
	/^(heading|toc|index|toa|header|footer|caption|footnote|endnote|table of|page number|line number|envelope)\b/;

/** A style's name as Press shows it: files hold some in small letters, such as heading 1. */
function shownName(written: string): string {
	const renamed = RENAMED[written];
	if (renamed !== undefined) return renamed;
	if (!SMALL_LETTERS.test(written)) return written;
	return written
		.replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
		.replace(/^To([ca])\b/i, (_, letter: string) => `TO${letter.toUpperCase()}`)
		.replace(" Of ", " of ");
}

function childValue(style: XmlElement | undefined, name: string): string | undefined {
	return findChild(style, name)?.attributes["w:val"];
}

/** The styles of a document's styles part, those based on others followed as they are asked for. */
class WrittenStyles implements StyleSheet {
	readonly paragraphDefault: string | undefined;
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
		this.names = new Map(
			[...this.written].map(([id, style]) => [id, shownName(childValue(style, "w:name") ?? "")]),
		);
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
		return layered(this.paragraphBase, this.table(table, "w:pPr"), ...layers, own);
	}

	text(own: Properties, { table, style }: TextAround): Properties {
		const styled = this.table(style, "w:rPr");
		const around = layered(this.textBase, this.table(table, "w:rPr"), styled);
		const character = this.table(own.get("w:rStyle")?.attributes["w:val"], "w:rPr");
		return layered(toggled(around, character), own);
	}

	table(id: string | undefined, part: string): Properties {
		const key = `${part} ${id}`;
		const together = this.chains.get(key) ?? this.follow(id, part, 0);
		this.chains.set(key, together);
		return together;
	}

	/** What a style and those it is based on set of `part`. */
	private follow(id: string | undefined, part: string, depth: number): Properties {
		const style = this.written.get(id ?? "");
		if (style === undefined || depth > MOST_BASES) return propertiesOf(undefined);
		const base = this.follow(childValue(style, "w:basedOn"), part, depth + 1);
		return layered(base, propertiesOf(findChild(style, part)));
	}
}

/** Reads the root of a document's styles part; without one, styles set nothing. */
export function readStyles(root: XmlElement | undefined): StyleSheet {
	return new WrittenStyles(root);
}
