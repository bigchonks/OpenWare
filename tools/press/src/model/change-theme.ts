import { builtInTheme } from "./built-in-themes.ts";
import { THEME_PART, THEME_TYPE } from "./new-document.ts";
import type { OpenDocument } from "./open-document.ts";
import {
	findPart,
	type OfficePackage,
	relatedPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { childElements, findChild, withChildren, type XmlElement } from "./xml.ts";

const OBJECT_DEFAULTS = "a:objectDefaults";

/** A theme with the defaults for new objects of the one it takes the place of, which are no part of a theme's look. */
function withDefaultsOf(theme: XmlElement, before: XmlElement | undefined): XmlElement {
	const kept = findChild(before, OBJECT_DEFAULTS);
	if (before === undefined || kept === undefined) return theme;
	const children = childElements(theme).map((each) =>
		each.name === OBJECT_DEFAULTS ? kept : each,
	);
	// The defaults may need the namespaces that the root declares.
	const attributes = { ...before.attributes, ...theme.attributes };
	return { ...withChildren(theme, children), attributes };
}

/** The document's package with another theme, given as the root of its part. */
export function withTheme({ pack, main }: OpenDocument, theme: XmlElement): OfficePackage {
	const known = relatedPart(pack, main, "theme");
	const path = known ?? THEME_PART;
	const changed = withDefaultsOf(theme, findPart(pack, path));
	const held = withContentType(withPart(pack, path, changed), path, THEME_TYPE);
	return known === undefined ? relateParts(held, main, "theme", path).pack : held;
}

const ELEMENTS = "a:themeElements";
/** The schemes of a theme, in the order that its part holds them. */
const SCHEMES = ["a:clrScheme", "a:fontScheme", "a:fmtScheme"];

/** The document's package with one scheme of its theme changed. What a broken or missing theme lacks comes from Openware's. */
export function withScheme(document: OpenDocument, scheme: XmlElement): OfficePackage {
	const { pack, main } = document;
	const usual = builtInTheme("Openware");
	const root = findPart(pack, relatedPart(pack, main, "theme") ?? THEME_PART) ?? usual;
	const elements = findChild(root, ELEMENTS);
	const schemes = SCHEMES.flatMap((name) => {
		if (name === scheme.name) return [scheme];
		return findChild(elements, name) ?? findChild(usual, `${ELEMENTS}/${name}`) ?? [];
	});
	const more = childElements(elements).filter(({ name }) => !SCHEMES.includes(name));
	const changed: XmlElement = {
		name: ELEMENTS,
		attributes: elements?.attributes ?? {},
		children: [...schemes, ...more],
	};
	const others = childElements(root).filter(({ name }) => name !== ELEMENTS);
	return withTheme(document, withChildren(root, [changed, ...others]));
}
