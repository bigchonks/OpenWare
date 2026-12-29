import { twinName } from "./built-in-styles.ts";
import { withStyleChanged } from "./change-style.ts";
import { defaultStyle, freeId } from "./ensure-style.ts";
import { type HeldStyle, relatedStyle } from "./held-style.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { NO_FORMAT, type StyleFormat } from "./own-format.ts";
import type { GivenStyle, StyleType } from "./style-arguments.ts";
import { addStyles, styleElements, withFormat, withStyleValue } from "./style-elements.ts";
import { checkedNames, freeStyleName } from "./style-names.ts";
import { element, type XmlElement } from "./xml.ts";

/** What a new style is made from: what it is based on where nothing else is given, and what it sets. */
export interface StyleSource {
	/** The name of the paragraph style it is for, or of the character style, undefined for the default one. */
	readonly base: string | undefined;
	readonly format: StyleFormat;
}

/** The elements of a new style that sets some formatting, and of the character style that goes with a linked one. */
function newStyle(
	document: OpenDocument,
	{ name, type, format }: { name: string; type: StyleType; format: StyleFormat },
): readonly [style: XmlElement, ...twin: XmlElement[]] {
	const styles = styleElements(document);
	const made = (id: string, kind: string, called: string) =>
		element("w:style", { "w:type": kind, "w:customStyle": 1, "w:styleId": id }, [
			element("w:name", { "w:val": called }),
		]);
	const id = freeId(styles, name);
	if (type === "Character") return [withFormat(made(id, "character", name), format)];
	const own = withFormat(made(id, "paragraph", name), format);
	if (type === "Paragraph") return [own];
	const called = freeStyleName(document, twinName(name));
	const twinId = freeId([...styles, own], called);
	const base = defaultStyle(styles, "character");
	const twin = withStyleValue(made(twinId, "character", called), "w:basedOn", base);
	return [
		withStyleValue(own, "w:link", twinId),
		withStyleValue(twin, "w:link", own.attributes["w:styleId"]),
	];
}

/** The document's package with a new style of the user's, made from some formatting and what is given beside it, and its id. */
export function withNewStyle(
	document: OpenDocument,
	type: StyleType,
	given: GivenStyle,
	source: StyleSource,
): HeldStyle {
	const isOfText = type === "Character";
	const [name, ...aliases] = checkedNames(document, given.name ?? freeStyleName(document));
	const format = isOfText ? { ...NO_FORMAT, text: source.format.text } : source.format;
	const usual = defaultStyle(styleElements(document), isOfText ? "character" : "paragraph");
	const base =
		source.base === undefined
			? { pack: document.pack, id: usual }
			: relatedStyle(document, source.base, isOfText);
	const holder = openDocument(base.pack);
	const [style, ...twin] = newStyle(holder, { name, type, format });
	const id = style.attributes["w:styleId"] ?? "";
	const based = withStyleValue(style, "w:basedOn", base.id);
	const named = withStyleValue(based, "w:aliases", aliases.join(",") || undefined);
	const pack = addStyles(holder, [named, ...twin]);
	const settings = { ...given, name: undefined, addToGallery: given.addToGallery ?? true };
	return { pack: withStyleChanged(openDocument(pack), id, settings), id };
}
