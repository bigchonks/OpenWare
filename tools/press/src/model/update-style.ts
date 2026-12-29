import { withStyleChanged } from "./change-style.ts";
import type { CursorFormat } from "./cursor-format.ts";
import { groundOf, ownFormat, styleSettings } from "./held-style.ts";
import { NO_LIST } from "./list-names.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { mergedFormat, NO_FORMAT, type StyleFormat } from "./own-format.ts";
import type { OfficePackage } from "./package.ts";
import { changeStyle, withFormat, withTwinsLike } from "./style-elements.ts";
import { argumentsOf, shownFormat } from "./style-format.ts";
import type { XmlElement } from "./xml.ts";

/** The formatting that the styles of the cursor's paragraph and text give them together, in place of that of the style `id`. */
function styledFormat(
	{ looks: { styles } }: OpenDocument,
	id: string,
	{ style, textStyle }: CursorFormat,
	isCharacter: boolean,
): readonly StyleFormat[] {
	const name = isCharacter ? textStyle : style;
	const from = styles.idNamed(name ?? "");
	if (from === undefined || from === id) return [];
	const setBy = (part: "w:pPr" | "w:rPr"): XmlElement => ({
		...{ name: part, attributes: {} },
		children: [...styles.table(from, part).values()],
	});
	return [{ paragraph: setBy("w:pPr"), text: setBy("w:rPr") }];
}

/** The document's package with one of its styles looking as what the cursor is in does. */
export function withStyleUpdated(
	document: OpenDocument,
	id: string,
	cursor: CursorFormat,
): OfficePackage {
	const { isCharacter } = groundOf(document, id);
	const other = styledFormat(document, id, cursor, isCharacter);
	const format = mergedFormat(ownFormat(document, id), ...other, cursor.own);
	const written = changeStyle(document, id, (style) =>
		withFormat(style, isCharacter ? { ...format, paragraph: NO_FORMAT.paragraph } : format),
	);
	if (other.length === 0) return withTwinsLike({ ...document, pack: written }, id);
	// What the style had and what the cursor is in has not is still there.
	const holder = openDocument(written);
	const wanted = shownFormat(document.looks, cursor.block, cursor.look, isCharacter);
	const { paragraph, tabs, ...given } = argumentsOf(wanted, styleSettings(holder, id));
	if (isCharacter) return withStyleChanged(holder, id, given);
	const numbering = wanted.numbering === NO_LIST ? NO_LIST : undefined;
	return withStyleChanged(holder, id, { ...given, paragraph, tabs, numbering });
}
