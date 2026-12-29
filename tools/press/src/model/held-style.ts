import { t } from "../text.ts";
import { availableStyles, findStyle } from "./apply-style.ts";
import { builtInStyle } from "./built-in-styles.ts";
import { ensureBuiltInStyle } from "./ensure-built-in-style.ts";
import { ensureNormal } from "./normal-style.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { NO_FORMAT, type StyleFormat } from "./own-format.ts";
import type { OfficePackage } from "./package.ts";
import { LINKED, NO_STYLE, type StyleType } from "./style-arguments.ts";
import { formatOf, styleElements } from "./style-elements.ts";
import { type ShownFormat, type StyleGround, shownStyleFormat } from "./style-format.ts";
import type { StyleEntry } from "./styles.ts";

/** A document's package with a style in it, and the style's id. */
export interface HeldStyle {
	readonly pack: OfficePackage;
	readonly id: string;
}

/** All the settings of a style, by the names that style.create gives them. */
export interface ShownStyle extends ShownFormat {
	/** Its name and the others it goes by, with commas between them. */
	readonly name: string;
	readonly type: StyleType;
	readonly basedOn: string;
	/** The style of a new paragraph after one in it, or "" for a style of text alone. */
	readonly next: string;
	readonly addToGallery: boolean;
	readonly autoUpdate: boolean;
}

// Finding a style

/** Whether a style is one of text alone. */
export function isCharacter({ type }: Pick<StyleEntry, "type">): boolean {
	return type === "character";
}

/** The paragraph style that a linked one's character style goes with, or any other style itself. */
function wholeStyle(document: OpenDocument, style: StyleEntry): StyleEntry {
	if (!isCharacter(style) || style.link === undefined) return style;
	const linked = availableStyles(document).find(
		({ id, type }) => id === style.link && type === "paragraph",
	);
	return linked ?? style;
}

/** The style that a command changes by its name, a linked one whole. Throws a problem when there is none. */
export function changedStyle(document: OpenDocument, name: string): StyleEntry {
	const style = findStyle(document, name);
	if (style === undefined) throw new Error(t("problem.no-style", { name }));
	return wholeStyle(document, style);
}

/** Throws a problem for the default style of text, which nothing changes. */
export function checkChangeable({ name, type, isDefault }: StyleEntry): void {
	if (isDefault && type === "character") throw new Error(t("problem.style-fixed", { name }));
}

/** The document's package with a style that it can use, and the style's id there. */
export function holdStyle(document: OpenDocument, style: StyleEntry): HeldStyle {
	const { name, type } = style;
	const known = document.looks.styles.entries.find(
		(each) => each.name === name && each.type === type,
	);
	if (known !== undefined) return { pack: document.pack, id: known.id };
	checkChangeable(style);
	return builtInStyle(name) === undefined
		? ensureNormal(document)
		: ensureBuiltInStyle(document, name);
}

/** What a style of the document is, by its id. */
export function entryOf(document: OpenDocument, id: string): StyleEntry {
	const entry = document.looks.styles.entries.find((each) => each.id === id);
	if (entry === undefined) throw new Error(`The document has no style ${id}`);
	return entry;
}

/** The style that another one names, and the package with it. Throws a problem for one of the other kind. */
export function relatedStyle(document: OpenDocument, name: string, ofText: boolean): HeldStyle {
	const style = changedStyle(document, name);
	const held = holdStyle(document, style);
	if (isCharacter(style) === ofText) return held;
	const twin = ofText ? entryOf(openDocument(held.pack), held.id).link : undefined;
	if (twin !== undefined) return { ...held, id: twin };
	const kind = ofText ? "problem.not-character-style" : "problem.not-paragraph-style";
	throw new Error(t(kind, { name: style.name }));
}

// What a style is

/** What the formatting of a style stands on. */
export function groundOf(document: OpenDocument, id: string): StyleGround {
	const entry = entryOf(document, id);
	return {
		document,
		name: entry.name,
		isCharacter: isCharacter(entry),
		base: entry.basedOn ?? "",
	};
}

/** What a style sets itself. */
export function ownFormat(document: OpenDocument, id: string): StyleFormat {
	const elements = styleElements(document);
	return formatOf(elements.find(({ attributes }) => attributes["w:styleId"] === id));
}

/** What a style would look like if it set nothing itself. */
export function inheritedFormat(document: OpenDocument, id: string): ShownFormat {
	return shownStyleFormat(groundOf(document, id), NO_FORMAT);
}

function typeOf(document: OpenDocument, { type, link }: StyleEntry): StyleType {
	if (type === "character") return "Character";
	const { entries } = document.looks.styles;
	const isLinked = entries.some((each) => each.id === link && isCharacter(each));
	return isLinked ? LINKED : "Paragraph";
}

/** All the settings of a style of the document. */
export function styleSettings(document: OpenDocument, id: string): ShownStyle {
	const { styles } = document.looks;
	const entry = entryOf(document, id);
	return {
		name: [entry.name, ...entry.aliases].join(","),
		type: typeOf(document, entry),
		basedOn: styles.nameOf(entry.basedOn) ?? NO_STYLE,
		next: isCharacter(entry) ? "" : (styles.nameOf(styles.nextOf(id)) ?? entry.name),
		...shownStyleFormat(groundOf(document, id), ownFormat(document, id)),
		addToGallery: entry.isQuick,
		autoUpdate: entry.isAutomatic,
	};
}
