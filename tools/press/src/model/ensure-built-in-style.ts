import { builtInStyle, twinName, writeStyle } from "./built-in-styles.ts";
import { FILLED_ROUND } from "./bullet-library.ts";
import { libraryFormat } from "./bullets.ts";
import { ensurePart } from "./ensure-part.ts";
import { defaultStyle, freeId } from "./ensure-style.ts";
import { withIndent } from "./indents.ts";
import { addList, newLevels } from "./new-list.ts";
import { FIRST_NUMBER } from "./number-library.ts";
import { libraryNumberFormat } from "./numbers.ts";
import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { withProperty } from "./properties.ts";
import type { BuiltInStyle } from "./style-catalog.ts";
import { readStyles } from "./styles.ts";
import { childrenNamed, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** A document that styles are added to, whose theme colours them. */
type StyledDocument = Pick<OpenDocument, "pack" | "main" | "looks">;

/** A document's package with a style in it, and the style's id. */
interface Ensured {
	readonly pack: OfficePackage;
	readonly id: string;
}

/** How much further in each level of a style's list has its text, in points. */
const LEVEL_STEP = 36;

/** The levels of the list that a style's paragraphs are in: the style is in the first, which has its indent. */
function styleLevels({ list, indent }: BuiltInStyle, id: string): XmlElement[] {
	const format =
		list === "bullets" ? libraryFormat(FILLED_ROUND) : libraryNumberFormat(FIRST_NUMBER);
	return newLevels(format, new Set()).map((level, at) => {
		const own = findChild(level, "w:pPr") ?? element("w:pPr");
		const left = (indent?.left ?? 0) + LEVEL_STEP * at;
		const placed = withProperty(level, withIndent(own, { left }));
		return at === 0 ? withProperty(placed, element("w:pStyle", { "w:val": id })) : placed;
	});
}

/** The package with the list that a style puts its paragraphs in, if it does. */
function addStyleList(pack: OfficePackage, main: string, style: BuiltInStyle, id: string) {
	return style.list === undefined
		? { pack, list: undefined }
		: addList(pack, main, styleLevels(style, id));
}

/** The document with the styles that a style names, and their ids. */
function ensureNamed(document: StyledDocument, { basedOn, next }: BuiltInStyle) {
	const names = [basedOn, next].filter((name) => name !== undefined && name !== "Normal");
	const ids = new Map<string | undefined, string>();
	let { pack } = document;
	for (const name of names) {
		const ensured = ensureBuiltInStyle({ ...document, pack }, name ?? "");
		({ pack } = ensured);
		ids.set(name, ensured.id);
	}
	return { pack, ids };
}

function addStyle(document: StyledDocument, style: BuiltInStyle): Ensured {
	const { main, looks } = document;
	const { pack: named, ids } = ensureNamed(document, style);
	const { pack: holder, path } = ensurePart(named, main, "styles");
	const root = readPart(holder, path);
	const styles = childrenNamed(root, "w:style");
	const own = freeId(styles, style.name);
	const { pack, list } = addStyleList(holder, main, style, own);
	const paragraph = defaultStyle(styles, "paragraph");
	const character = defaultStyle(styles, "character");
	const usualBase = style.kind === "character" ? character : paragraph;
	const added = writeStyle(
		style,
		{
			own,
			twin: freeId(styles, twinName(style.name)),
			base: style.alone ? undefined : (ids.get(style.basedOn) ?? usualBase),
			twinBase: character,
			next: style.next === "Normal" ? paragraph : ids.get(style.next),
			list,
		},
		looks.theme,
	);
	const changed = withChildren(root, [...root.children, ...added]);
	return { pack: withPart(pack, path, changed), id: own };
}

/** The id of a built-in style, and the document's package, with the style where it had none. */
export function ensureBuiltInStyle(document: StyledDocument, name: string): Ensured {
	const { pack, path } = ensurePart(document.pack, document.main, "styles");
	const known = readStyles(readPart(pack, path)).idNamed(name);
	if (known !== undefined) return { pack, id: known };
	const style = builtInStyle(name);
	if (style === undefined) throw new Error(`${name} is no built-in style`);
	return addStyle({ ...document, pack }, style);
}
