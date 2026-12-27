import { usualId } from "./built-in-styles.ts";
import { ensurePart } from "./ensure-part.ts";
import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { booleanAttribute, childrenNamed, withChildren, type XmlElement } from "./xml.ts";

/** A built-in style that a document gets once something uses it. */
export interface NeededStyle {
	/** Its name as the state and files write it. */
	readonly name: string;
	readonly type: "paragraph" | "character" | "table";
	/** The id that files give it, where that is not its name without spaces. */
	readonly id?: string;
	/** Writes it with an id, based on the style with the id `base`, if any. */
	write(id: string, base: string | undefined): XmlElement;
}

/** The id of the style that paragraphs, text or tables have when they name none. */
export function defaultStyle(styles: readonly XmlElement[], type: string): string | undefined {
	return styles.find(
		(style) => style.attributes["w:type"] === type && booleanAttribute(style, "w:default"),
	)?.attributes["w:styleId"];
}

/** An id for a style named `name` that no style has yet. */
export function freeId(styles: readonly XmlElement[], name: string): string {
	const taken = new Set(styles.map((style) => style.attributes["w:styleId"]));
	const usual = usualId(name);
	let id = usual;
	for (let number = 1; taken.has(id); number += 1) id = `${usual}${number}`;
	return id;
}

/** The id of a style, and the document's package, with the style where it had none. */
export function ensureStyle(
	{ pack, main, looks }: Pick<OpenDocument, "pack" | "main" | "looks">,
	{ name, type, id: usual, write }: NeededStyle,
): { readonly pack: OfficePackage; readonly id: string } {
	const known = looks.styles.entries.find((each) => each.type === type && each.name === name);
	if (known !== undefined) return { pack, id: known.id };
	const { pack: holder, path } = ensurePart(pack, main, "styles");
	const root = readPart(holder, path);
	const styles = childrenNamed(root, "w:style");
	const id = freeId(styles, usual ?? name);
	const added = write(id, defaultStyle(styles, type));
	return { pack: withPart(holder, path, withChildren(root, [...root.children, added])), id };
}
