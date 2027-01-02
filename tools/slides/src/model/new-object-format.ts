import { withLineTakenOver } from "./change-line.ts";
import { copyRelated } from "./copy-related.ts";
import { currentSlide, documentPackage } from "./document.ts";
import { FILL_ELEMENTS } from "./fill.ts";
import { DEFINITIONS, type DefaultKind, NOT_OF_PARAGRAPH } from "./object-defaults.ts";
import { type OfficePackage, readPart, relatedPart } from "./package.ts";
import { propertiesOf } from "./read-transform.ts";
import { formattingAs, withFormatting } from "./run-properties.ts";
import { lookElements, withLookElements } from "./shape-fill.ts";
import { textBody, withTextBody } from "./text-body.ts";
import { paragraphsIn } from "./text-edit.ts";
import {
	childElements,
	element,
	findChild,
	replaceElement,
	withAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** What a new object is. An open shape, such as a bracket or a curve, follows the default for shapes without its fill and its text. */
export type NewKind = DefaultKind | "open-shape";

/** An object's element with a p:style in place of its own, or without one. */
function withShapeStyle(object: XmlElement, style: XmlElement | undefined): XmlElement {
	const others = childElements(object).filter(({ name }) => name !== "p:style");
	const place = others.findIndex(({ name }) => name === "p:spPr") + 1;
	const added = style === undefined ? [] : [{ ...style, name: "p:style" }];
	return withChildren(object, others.toSpliced(place, 0, ...added));
}

/** The look of a definition, with its outline as a new object has it: with the arrows of the object, if any. */
function lookFor(object: XmlElement, definition: XmlElement): XmlElement[] {
	const properties = propertiesOf(object);
	const own = findChild(properties, "a:ln");
	const look = lookElements(findChild(definition, "a:spPr"));
	const line = look.find(({ name }) => name === "a:ln");
	if (line === undefined) return own === undefined ? look : [...look, own];
	const geometry = findChild(properties, "a:custGeom") ?? findChild(properties, "a:prstGeom");
	if (geometry === undefined) return look;
	return look.map((each) => (each === line ? withLineTakenOver(line, own, geometry) : each));
}

/** Whether a definition draws an outline, by itself or through its style. */
function drawsOutline(definition: XmlElement): boolean {
	const line = findChild(definition, "a:spPr/a:ln");
	const paint = childElements(line).find(({ name }) => FILL_ELEMENTS.includes(name));
	if (paint !== undefined) return paint.name !== "a:noFill";
	return (findChild(definition, "a:style/a:lnRef")?.attributes.idx ?? "0") !== "0";
}

/** An open shape with the outline and effects of a definition. One that draws no outline would leave nothing to see, so the shape keeps its own then. */
function asOpenShape(object: XmlElement, definition: XmlElement): XmlElement {
	const isDrawn = drawsOutline(definition);
	const left = isDrawn ? FILL_ELEMENTS : [...FILL_ELEMENTS, "a:ln"];
	const look = lookFor(object, definition).filter(({ name }) => !left.includes(name));
	const references = isDrawn ? ["a:lnRef", "a:effectRef"] : ["a:effectRef"];
	const styled = references.reduce((current, name) => {
		const own = findChild(current, `p:style/${name}`);
		const given = findChild(definition, `a:style/${name}`);
		return own === undefined || given === undefined ? current : replaceElement(current, own, given);
	}, object);
	return withLookElements(styled, look);
}

/** An object that looks as a definition says. One that says nothing of it leaves it as it is. */
function withDefaultLook(object: XmlElement, definition: XmlElement): XmlElement {
	const look = lookElements(findChild(definition, "a:spPr"));
	const style = findChild(definition, "a:style");
	if (look.length === 0 && style === undefined) return object;
	return withShapeStyle(withLookElements(object, lookFor(object, definition)), style);
}

function isEmptyElement({ attributes, children }: XmlElement): boolean {
	return Object.keys(attributes).length + children.length === 0;
}

/** A new text box's a:bodyPr that lays text out as another does. Whether lines wrap follows from how the box is drawn. */
function withOwnWrap(given: XmlElement, usual: XmlElement): XmlElement {
	return withAttribute(given, "wrap", usual.attributes.wrap ?? "square");
}

/** The a:pPr that formats a paragraph as an a:defPPr does. */
function paragraphProperties(definition: XmlElement): XmlElement {
	const kept = childElements(definition).filter(({ name }) => !NOT_OF_PARAGRAPH.includes(name));
	return element("a:pPr", definition.attributes, kept);
}

/** A new object, whose text is one empty paragraph, with its text formatted as a definition says. */
function withDefaultText(object: XmlElement, definition: XmlElement, kind: NewKind): XmlElement {
	const body = textBody(object);
	const [paragraph] = paragraphsIn(body);
	const usual = findChild(body, "a:bodyPr") ?? element("a:bodyPr");
	const given = findChild(definition, "a:bodyPr");
	const layout = given === undefined || isEmptyElement(given) ? usual : given;
	const styles = childElements(findChild(definition, "a:lstStyle"));
	const level = styles.find(({ name }) => name === "a:defPPr");
	const own = findChild(paragraph, "a:pPr");
	const properties = level === undefined ? own : paragraphProperties(level);
	const end = findChild(paragraph, "a:endParaRPr") ?? element("a:endParaRPr");
	const characters = formattingAs("a:rPr", findChild(level, "a:defRPr"));
	const levels = styles.filter((each) => each !== level);
	return withTextBody(
		object,
		element(body.name, {}, [
			kind === "text-box" ? withOwnWrap(layout, usual) : layout,
			element("a:lstStyle", {}, levels),
			element("a:p", {}, [
				...(properties === undefined ? [] : [properties]),
				withFormatting(end, characters),
			]),
		]),
	);
}

/** A new object's element formatted as a definition says. Its place, size, shape and arrows stay. */
function withDefinitionOf(object: XmlElement, definition: XmlElement, kind: NewKind): XmlElement {
	if (kind === "open-shape") return asOpenShape(object, definition);
	const looking = withDefaultLook(object, definition);
	return kind === "line" ? looking : withDefaultText(looking, definition, kind);
}

/** How new objects of the current slide are formatted. */
interface NewObjectFormat {
	/** The presentation with what the formatting needs, such as a picture that fills shapes, added to it. */
	readonly pack: OfficePackage | null;
	/** Formats the element of a new object. */
	format(object: XmlElement): XmlElement;
}

/** How a new object of a kind is formatted: as the default in the theme of the current slide, if it has one. `from` is the presentation with parts that the object needs added to it. */
export function newObjectFormat(kind: NewKind, from = documentPackage()): NewObjectFormat {
	const slide = currentSlide();
	const unchanged: NewObjectFormat = { pack: from, format: (object) => object };
	if (from === null || slide === undefined) return unchanged;
	const path = relatedPart(from, slide.master.path, "theme");
	if (path === undefined) return unchanged;
	const name = DEFINITIONS[kind === "open-shape" ? "shape" : kind];
	const definition = findChild(readPart(from, path), `a:objectDefaults/${name}`);
	if (definition === undefined) return unchanged;
	const origin = { pack: from, path, isSame: true };
	const related = copyRelated(from, slide.path, origin, [definition]);
	const [ready = definition] = related.elements;
	return { pack: related.pack, format: (object) => withDefinitionOf(object, ready, kind) };
}
