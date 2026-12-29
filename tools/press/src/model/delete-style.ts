import type { OpenDocument } from "./open-document.ts";
import { findPart, type OfficePackage, relationshipsOf, withPart } from "./package.ts";
import { withoutProperties } from "./properties.ts";
import { changeStyles, withStyleValue, withTwinsLike } from "./style-elements.ts";
import type { StyleEntry } from "./styles.ts";
import { childElements, findChild, withChildren, type XmlElement, type XmlNode } from "./xml.ts";

/** What names a style in the text of a document and in the levels of its lists. */
const NAMING = ["w:pStyle", "w:rStyle"];

/** The kinds of parts beside the main one whose text or lists can name a style. */
const NAMING_PARTS = ["header", "footer", "footnotes", "endnotes", "comments", "numbering"];

/** An element without what names one of some styles in it, however deep, or the same one where nothing does. */
function withoutNamed(parent: XmlElement, ids: ReadonlySet<string>): XmlElement {
	const isNaming = ({ name, attributes }: XmlElement) =>
		NAMING.includes(name) && ids.has(attributes["w:val"] ?? "");
	const children = parent.children.flatMap<XmlNode>((child) => {
		if (typeof child === "string") return [child];
		return isNaming(child) ? [] : [withoutNamed(child, ids)];
	});
	const isSame =
		children.length === parent.children.length &&
		children.every((child, at) => child === parent.children[at]);
	return isSame ? parent : withChildren(parent, children);
}

/** The document's package whose paragraphs, text and lists no longer name some styles. */
function withoutNames({ pack, main }: OpenDocument, ids: ReadonlySet<string>): OfficePackage {
	const related = relationshipsOf(pack, main).filter(({ kind }) => NAMING_PARTS.includes(kind));
	const paths = new Set([main, ...related.map(({ target }) => target)]);
	return [...paths].reduce((changed, path) => {
		const root = findPart(changed, path);
		if (root === undefined) return changed;
		const after = withoutNamed(root, ids);
		return after === root ? changed : withPart(changed, path, after);
	}, pack);
}

function idIn(style: XmlElement, name: string): string {
	return findChild(style, name)?.attributes["w:val"] ?? "";
}

/** The document's package without a style and the character style that goes with it. What was in it has the default style then, and the styles based on it go on with its base. */
export function withoutStyle(document: OpenDocument, { id, link }: StyleEntry): OfficePackage {
	const { entries } = document.looks.styles;
	const gone = new Map(
		entries.filter((each) => each.id === id || each.id === link).map((each) => [each.id, each]),
	);
	const pack = changeStyles(
		{ ...document, pack: withoutNames(document, new Set(gone.keys())) },
		(style) => {
			if (gone.has(style.attributes["w:styleId"] ?? "")) return undefined;
			const base = gone.get(idIn(style, "w:basedOn"));
			const based = base === undefined ? style : withStyleValue(style, "w:basedOn", base.basedOn);
			const named = childElements(based)
				.filter(({ name }) => ["w:next", "w:link"].includes(name))
				.filter(({ attributes }) => gone.has(attributes["w:val"] ?? ""));
			return withoutProperties(based, ...named.map(({ name }) => name));
		},
	);
	const children = entries.filter(({ basedOn }) => gone.has(basedOn ?? ""));
	return children.reduce(
		(changed, child) => withTwinsLike({ ...document, pack: changed }, child.id),
		pack,
	);
}
