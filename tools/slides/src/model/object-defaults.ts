import type { DrawingContext } from "./colour.ts";
import { lookOf, withLookFrom } from "./copied-look.ts";
import { copyRelated } from "./copy-related.ts";
import { changeSlides, currentSlide, documentPackage, presentation } from "./document.ts";
import type { DrawnObject } from "./objects.ts";
import { readPart, relatedPart, withPart } from "./package.ts";
import { propertiesOf } from "./read-transform.ts";
import { completeFormatting, formattingAs } from "./run-properties.ts";
import { lookElements } from "./shape-fill.ts";
import { textBody, wholeBodyProperties } from "./text-body.ts";
import { paragraphsIn, typedFormat } from "./text-edit.ts";
import { THEME_ORDER } from "./theme-variant.ts";
import { withoutUnusedRelationships } from "./unused-relationships.ts";
import { childElements, element, findChild, withElements, type XmlElement } from "./xml.ts";

/** What a theme has object defaults for, by the names of the elements in its a:objectDefaults that hold them. */
export const DEFINITIONS = { shape: "a:spDef", line: "a:lnDef", "text-box": "a:txDef" } as const;

/** A kind of object that has defaults of its own. */
export type DefaultKind = keyof typeof DEFINITIONS;

/** What a:objectDefaults may hold, in the order Office Open XML wants it. */
const DEFAULTS_ORDER = [...Object.values(DEFINITIONS), "a:extLst"];

/** The elements of a:pPr that are no formatting of the paragraph itself. */
export const NOT_OF_PARAGRAPH: readonly string[] = ["a:defRPr", "a:extLst"];

/** The elements of a p:spPr that give an object's fill, outline and effects. A definition cannot name the slide's background as the fill, so a shape filled with it gives no fill. */
function lookIn(source: XmlElement): XmlElement[] {
	const own = lookElements(propertiesOf(source));
	return source.attributes.useBgFill === undefined ? own : [element("a:noFill"), ...own];
}

/** The a:defPPr with the formatting of a text's first paragraph and of its first characters. */
function paragraphDefinition(object: DrawnObject, body: XmlElement): XmlElement {
	const properties = findChild(paragraphsIn(body)[0], "a:pPr") ?? element("a:pPr");
	const { lvl: _, ...attributes } = properties.attributes;
	const kept = childElements(properties).filter(({ name }) => !NOT_OF_PARAGRAPH.includes(name));
	const own = typedFormat(body, { start: 0, slideNumber: 1 });
	const paragraph = object.text?.paragraphs[0];
	// A placeholder's text takes from its layout what other text has of its own.
	const isFollowing = object.placeholder !== null && paragraph !== undefined;
	const characters = isFollowing
		? completeFormatting(own === undefined ? paragraph.defaults : [own, ...paragraph.defaults])
		: own;
	const aligned = isFollowing ? { ...attributes, algn: paragraph.align } : attributes;
	return element("a:defPPr", aligned, [...kept, formattingAs("a:defRPr", characters)]);
}

/** The a:bodyPr and a:lstStyle of a definition. */
function textDefinition(object: DrawnObject): XmlElement[] {
	if (object.text === null) return [element("a:bodyPr"), element("a:lstStyle")];
	const body = textBody(object.source);
	const levels = childElements(findChild(body, "a:lstStyle"));
	return [
		wholeBodyProperties(object.text.bodies),
		element("a:lstStyle", {}, [
			paragraphDefinition(object, body),
			...levels.filter(({ name }) => name !== "a:defPPr"),
		]),
	];
}

/** The definition that makes new objects look like one that there is. */
function definitionOf(object: DrawnObject, kind: DefaultKind, context: DrawingContext): XmlElement {
	// What it takes from its placeholder or group, a new object could not.
	const isFollowing = object.placeholder !== null || object.fill.kind === "group";
	const source = isFollowing
		? withLookFrom(object, lookOf(object, context), context)
		: object.source;
	const style = findChild(source, "p:style");
	return element(DEFINITIONS[kind], {}, [
		element("a:spPr", {}, lookIn(source)),
		...textDefinition(object),
		...(style === undefined ? [] : [{ ...style, name: "a:style" }]),
	]);
}

/** A theme's root element with a definition among its object defaults, in place of the one of its kind. */
function withDefinition(theme: XmlElement, definition: XmlElement): XmlElement {
	const before = findChild(theme, "a:objectDefaults") ?? element("a:objectDefaults");
	const defaults = withElements(before, {
		order: DEFAULTS_ORDER,
		replaced: [definition.name],
		added: [definition],
	});
	return withElements(theme, {
		order: THEME_ORDER,
		replaced: ["a:objectDefaults"],
		added: [defaults],
	});
}

/** Makes an object of the current slide what new ones of its kind look like, on the slides of every slide master. */
export function setObjectDefault(object: DrawnObject, kind: DefaultKind): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const definition = definitionOf(object, kind, slide.colours);
	const origin = { pack, path: slide.path, isSame: true };
	const themes = (presentation()?.masters ?? [])
		.map(({ path }) => relatedPart(pack, path, "theme"))
		.filter((path) => path !== undefined);
	const changed = [...new Set(themes)].reduce((current, path) => {
		const related = copyRelated(current, path, origin, [definition]);
		const [ready = definition] = related.elements;
		const root = withDefinition(readPart(related.pack, path), ready);
		const written = withPart(related.pack, path, root);
		return withoutUnusedRelationships(written, path, new Set(["image"]));
	}, pack);
	changeSlides(changed);
}
