import { decodeEntities, scanHtml } from "../security/html.ts";
import { cssDeclarations, type Declaration } from "./css.ts";

function shifted(declarations: Declaration[], start: number): Declaration[] {
	return declarations.map((found) => ({ ...found, offset: start + found.offset }));
}

/**
 * The declarations of a tool's index.html, in `<style>` elements and `style` attributes. Offsets
 * point into the HTML; in an attribute with character references they are close, not exact.
 */
export function htmlDeclarations(text: string): Declaration[] {
	const scan = scanHtml(text);
	const elements = scan.rawText
		.filter((raw) => raw.tag === "style")
		.flatMap((raw) => shifted(cssDeclarations(raw.text), raw.offset));
	const attributes = scan.tags
		.flatMap((tag) => tag.attributes)
		.filter((attribute) => attribute.name === "style")
		.flatMap((attribute) =>
			shifted(cssDeclarations(decodeEntities(attribute.raw), true), attribute.offset),
		);
	return [...elements, ...attributes];
}
