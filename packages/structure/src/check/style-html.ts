import { decodeEntities } from "../security/html.ts";
import { cssDeclarations, type Declaration } from "./css.ts";

const COMMENT = /<!--[\s\S]*?-->/g;
const STYLE_ELEMENT = /<style\b[^>]*>([\s\S]*?)(?:<\/style\s*>|$)/dgi;
const TAG =
	/<[a-zA-Z][^\s/>]*((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/dg;
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/dg;

function styleElements(html: string): Declaration[] {
	return [...html.matchAll(STYLE_ELEMENT)].flatMap((match) => {
		const start = match.indices?.[1]?.[0] ?? match.index;
		return cssDeclarations(match[1] ?? "").map((found) => ({
			...found,
			offset: start + found.offset,
		}));
	});
}

function styleAttribute(attribute: RegExpExecArray, base: number): Declaration[] {
	if (attribute[1]?.toLowerCase() !== "style") return [];
	const group = [2, 3, 4].find((index) => attribute[index] !== undefined);
	if (group === undefined) return [];
	const start = base + (attribute.indices?.[group]?.[0] ?? 0);
	return cssDeclarations(decodeEntities(attribute[group] ?? ""), true).map((found) => ({
		...found,
		offset: start + found.offset,
	}));
}

function styleAttributes(html: string): Declaration[] {
	return [...html.matchAll(TAG)].flatMap((tag) => {
		const base = tag.indices?.[1]?.[0] ?? tag.index;
		return [...(tag[1] ?? "").matchAll(ATTRIBUTE)].flatMap((attribute) =>
			styleAttribute(attribute, base),
		);
	});
}

/**
 * The declarations of a tool's index.html, in `<style>` elements and `style` attributes. Offsets
 * point into the HTML; in an attribute with character references they are close, not exact.
 */
export function htmlDeclarations(text: string): Declaration[] {
	const html = text.replace(COMMENT, (comment) => comment.replace(/[^\n]/g, " "));
	return [...styleElements(html), ...styleAttributes(html)];
}
