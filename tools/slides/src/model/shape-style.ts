import { element, type XmlElement } from "./xml.ts";

/** One of the theme's formats, by its place in its list from 1, or 0 for none, and the colour it is drawn in. */
interface FormatReference {
	readonly index: number;
	readonly colour: XmlElement;
}

/** What a shape's style takes from the theme. */
interface StyleReferences {
	readonly line: FormatReference;
	readonly fill: FormatReference;
	readonly effect: FormatReference;
	/** The colour of its text, which is in the theme's body font. */
	readonly text: XmlElement;
}

/** The theme's colour `name`, such as accent1, with `changes` made to it. */
export function schemeColour(name: string, ...changes: readonly XmlElement[]): XmlElement {
	return element("a:schemeClr", { val: name }, changes);
}

/** A shape's p:style. */
export function shapeStyle({ line, fill, effect, text }: StyleReferences): XmlElement {
	return element("p:style", {}, [
		element("a:lnRef", { idx: line.index }, [line.colour]),
		element("a:fillRef", { idx: fill.index }, [fill.colour]),
		element("a:effectRef", { idx: effect.index }, [effect.colour]),
		element("a:fontRef", { idx: "minor" }, [text]),
	]);
}

/** The style of a shape filled in the theme's colour `name`, with a thin darker outline and light text, as new shapes have it. */
export function filledStyle(name: string): XmlElement {
	const colour = schemeColour(name);
	return shapeStyle({
		line: { index: 2, colour: schemeColour(name, element("a:shade", { val: 50_000 })) },
		fill: { index: 1, colour },
		effect: { index: 0, colour },
		text: schemeColour("lt1"),
	});
}
