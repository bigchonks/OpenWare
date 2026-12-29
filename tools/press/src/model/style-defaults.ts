import { type DefaultLook, writeDefaults } from "./built-in-styles.ts";
import { mergedFormat, NO_FORMAT, type StyleFormat } from "./own-format.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** What the root of a styles part sets where no style says otherwise. */
export function readDefaults(root: XmlElement | undefined): StyleFormat {
	const defaults = findChild(root, "w:docDefaults");
	return {
		paragraph: findChild(defaults, "w:pPrDefault/w:pPr") ?? NO_FORMAT.paragraph,
		text: findChild(defaults, "w:rPrDefault/w:rPr") ?? NO_FORMAT.text,
	};
}

/** The formatting that sets a size of text and a spacing where no style says otherwise. */
export function defaultsLike(look: DefaultLook): StyleFormat {
	return readDefaults(element("w:styles", {}, [writeDefaults(look)]));
}

/** The root of a styles part that sets other formatting where no style says otherwise. */
export function withDefaults(root: XmlElement, { paragraph, text }: StyleFormat): XmlElement {
	const defaults = element("w:docDefaults", {}, [
		element("w:rPrDefault", {}, [text]),
		element("w:pPrDefault", {}, [paragraph]),
	]);
	const others = childElements(root).filter(({ name }) => name !== defaults.name);
	return withChildren(root, [defaults, ...others]);
}

/** A holder of properties, such as a w:pPr, whose properties of some names are those of another one, or none where that has none. */
export function withThoseOf(
	holder: XmlElement,
	other: XmlElement,
	names: readonly string[],
): XmlElement {
	const taken = childElements(other).filter(({ name }) => names.includes(name));
	return taken.reduce(withProperty, withoutProperties(holder, ...names));
}

/** Formatting put together, the last over those before. */
export function layeredFormats(formats: readonly StyleFormat[]): StyleFormat {
	return mergedFormat(NO_FORMAT, ...formats);
}
