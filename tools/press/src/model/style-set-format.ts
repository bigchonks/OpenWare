import { builtInStyle } from "./built-in-styles.ts";
import type { OpenDocument } from "./open-document.ts";
import type { StyleFormat } from "./own-format.ts";
import { findPart, relatedPart } from "./package.ts";
import { withoutProperties } from "./properties.ts";
import { basesOf } from "./style-bases.ts";
import { layeredFormats, readDefaults, withDefaults, withThoseOf } from "./style-defaults.ts";
import { formatOf, withFormat, withStyleValue } from "./style-elements.ts";
import { readStyles, type StyleEntry, type StyleSheet } from "./styles.ts";
import { childrenNamed, element, findChild, type XmlElement } from "./xml.ts";

/** The defaults that a style set has: the size of text, and the space after paragraphs and between lines. */
const DEFAULT_SIZES = ["w:sz", "w:szCs"];
const DEFAULT_SPACING = ["w:spacing"];

/** What a style keeps whichever set the document has: the list that its paragraphs are in, and the language of its text. */
const KEPT_OF_PARAGRAPHS = ["w:numPr"];
const KEPT_OF_TEXT = ["w:lang"];

/** The root of a document's styles part, or undefined for one without any. */
export function stylesRoot({ pack, main }: Pick<OpenDocument, "pack" | "main">) {
	return findPart(pack, relatedPart(pack, main, "styles") ?? "");
}

/** Whether a style is one that style sets redefine: a built-in one for paragraphs or text. */
export function isOfSets({ type, isCustom, isDefault }: StyleEntry): boolean {
	if (isCustom) return false;
	return type === "paragraph" || (type === "character" && !isDefault);
}

/** The id of the style that a built-in one is based on as Press has it. */
export function usualBase(styles: StyleSheet, entry: StyleEntry): string | undefined {
	const style = builtInStyle(entry.name);
	if (entry.isDefault || style?.alone) return undefined;
	if (style === undefined) return entry.basedOn;
	if (style.basedOn !== undefined) return styles.idNamed(style.basedOn) ?? entry.basedOn;
	return styles.entries.find(({ type, isDefault }) => isDefault && type === entry.type)?.id;
}

/** Defaults with those that a style set has in place of their own. */
export function withSetDefaults(own: StyleFormat, set: StyleFormat): StyleFormat {
	return {
		paragraph: withThoseOf(own.paragraph, set.paragraph, DEFAULT_SPACING),
		text: withThoseOf(own.text, set.text, DEFAULT_SIZES),
	};
}

/** The formatting that a set gives a style, with what the style keeps of its own. */
export function withKept(own: StyleFormat, set: StyleFormat): StyleFormat {
	return {
		paragraph: withThoseOf(set.paragraph, own.paragraph, KEPT_OF_PARAGRAPHS),
		text: withThoseOf(set.text, own.text, KEPT_OF_TEXT),
	};
}

/** The formatting of each style of a set, by the names of the styles. */
export function setFormats(root: XmlElement): ReadonlyMap<string, StyleFormat> {
	const written = childrenNamed(root, "w:style");
	const entries = readStyles(root).entries.filter(isOfSets);
	return new Map(
		entries.map(({ id, name }) => {
			const style = written.find(({ attributes }) => attributes["w:styleId"] === id);
			return [name, formatOf(style)];
		}),
	);
}

/** What a style sets over the one that it is usually based on, with what it has from others between them. */
function wholeFormat(
	styles: StyleSheet,
	written: ReadonlyMap<string | undefined, XmlElement>,
	entry: StyleEntry,
): StyleFormat {
	const bases = [...basesOf(styles.entries, entry.id)];
	const end = bases.indexOf(usualBase(styles, entry) ?? "");
	const own = end < 0 ? bases : bases.slice(0, end);
	return layeredFormats(own.reverse().map((id) => formatOf(written.get(id))));
}

/** The style set that a document's defaults and built-in styles make, as the root of a styles part. */
export function documentStyleSet(document: OpenDocument): XmlElement {
	const { styles } = document.looks;
	const root = stylesRoot(document);
	const written = new Map(
		childrenNamed(root, "w:style").map((style) => [style.attributes["w:styleId"], style]),
	);
	const kept = styles.entries.filter(isOfSets).map((entry) => {
		const { id, type } = entry;
		const isDefault = entry.isDefault ? 1 : undefined;
		const name = findChild(written.get(id), "w:name")?.attributes["w:val"];
		const attributes = { "w:type": type, "w:default": isDefault, "w:styleId": id };
		const style = element("w:style", attributes, [element("w:name", { "w:val": name })]);
		const { paragraph, text } = wholeFormat(styles, written, entry);
		return withStyleValue(
			withFormat(style, {
				paragraph: withoutProperties(paragraph, ...KEPT_OF_PARAGRAPHS),
				text: withoutProperties(text, ...KEPT_OF_TEXT),
			}),
			"w:basedOn",
			usualBase(styles, entry),
		);
	});
	const defaults = withSetDefaults(layeredFormats([]), readDefaults(root));
	return withDefaults(element("w:styles", {}, kept), defaults);
}
