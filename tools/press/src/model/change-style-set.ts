import { builtInStyle, writeUsualStyle } from "./built-in-styles.ts";
import { withSetNoted } from "./chosen-style-set.ts";
import { ensureBuiltInStyle } from "./ensure-built-in-style.ts";
import { ensurePart } from "./ensure-part.ts";
import type { OpenDocument } from "./open-document.ts";
import { NO_FORMAT, type StyleFormat } from "./own-format.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { readDefaults, withDefaults } from "./style-defaults.ts";
import {
	changeStyles,
	formatOf,
	withAllTwinsLike,
	withFormat,
	withStyleValue,
} from "./style-elements.ts";
import { isOfSets, setFormats, usualBase, withKept, withSetDefaults } from "./style-set-format.ts";
import { readStyles, type StyleEntry } from "./styles.ts";
import type { Theme } from "./theme.ts";
import type { XmlElement } from "./xml.ts";

/** A style set by its name. */
export interface NamedStyleSet {
	readonly name: string;
	/** The root of a styles part with its defaults and its styles. */
	readonly root: XmlElement;
}

/** The document's package with the built-in styles that a set has, those that the document lacked among them. */
function withStylesOf(document: OpenDocument, names: Iterable<string>): OfficePackage {
	return [...names]
		.filter((name) => builtInStyle(name) !== undefined)
		.reduce((pack, name) => ensureBuiltInStyle({ ...document, pack }, name).pack, document.pack);
}

/** The formatting that a set gives a style: its own, or for a style it does not have the usual one. Undefined for one that Press does not know. */
function formatIn(
	formats: ReadonlyMap<string, StyleFormat>,
	{ name, isDefault }: StyleEntry,
	theme: Theme,
): StyleFormat | undefined {
	const own = formats.get(name);
	if (own !== undefined) return own;
	if (isDefault) return NO_FORMAT;
	const usual = builtInStyle(name);
	return usual && formatOf(writeUsualStyle(usual, theme)[0]);
}

/** The document's package with the defaults of a set. */
function withDefaultsOf(document: Pick<OpenDocument, "pack" | "main">, set: XmlElement) {
	const { pack, path } = ensurePart(document.pack, document.main, "styles");
	const root = readPart(pack, path);
	const defaults = withSetDefaults(readDefaults(root), readDefaults(set));
	return { pack: withPart(pack, path, withDefaults(root, defaults)), path };
}

/** The document's package in a style set: its defaults and its built-in styles, but neither its theme nor the user's own styles. */
export function withStyleSet(document: OpenDocument, { name, root }: NamedStyleSet): OfficePackage {
	const { main, looks } = document;
	const formats = setFormats(root);
	const held = withStylesOf(document, formats.keys());
	const { pack, path } = withDefaultsOf({ pack: held, main }, root);
	const styles = readStyles(readPart(pack, path));
	const entries = new Map(styles.entries.filter(isOfSets).map((entry) => [entry.id, entry]));
	const changed = changeStyles({ pack, main }, (style) => {
		const entry = entries.get(style.attributes["w:styleId"] ?? "");
		const format = entry && formatIn(formats, entry, looks.theme);
		if (entry === undefined || format === undefined) return style;
		const based = withStyleValue(style, "w:basedOn", usualBase(styles, entry));
		return withFormat(based, withKept(formatOf(style), format));
	});
	const linked = withAllTwinsLike({ pack: changed, main }, new Set(entries.keys()));
	return withSetNoted({ pack: linked, main }, name, readDefaults(root).paragraph);
}
