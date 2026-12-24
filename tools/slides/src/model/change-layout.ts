import { withOwnTransform } from "./change-transforms.ts";
import { fitToPlace } from "./fit-to-place.ts";
import { type LayoutPlaces, placesNow, placesOn } from "./layout-places.ts";
import { withMissingPlaceholders } from "./missing-placeholders.ts";
import type { DrawnObject } from "./objects.ts";
import { type OfficePackage, readPart, withPart, withRelatedPart } from "./package.ts";
import { isFooter, placeholderMark, placeholderOf, UNPLACED_INDEX } from "./placeholder.ts";
import type { DrawnSlide, Layout } from "./presentation.ts";
import { withoutObjects } from "./remove-objects.ts";
import { plainText } from "./text.ts";
import { textBody, withTextBody } from "./text-body.ts";
import {
	childElements,
	element,
	findChild,
	replaceElement,
	withAttribute,
	withChildren,
	withoutElements,
	type XmlElement,
} from "./xml.ts";

/** Whether a slide's placeholder holds nothing that a new layout has to find a place for. */
function isEmpty({ source, text }: DrawnObject): boolean {
	return source.name === "p:sp" && plainText(text) === "";
}

/** A placeholder's element with `change` made to its p:ph. */
export function withMark(shape: XmlElement, change: (mark: XmlElement) => XmlElement): XmlElement {
	const mark = placeholderMark(shape);
	return mark === undefined ? shape : replaceElement(shape, mark, change(mark));
}

/** A shape whose text has no list styles or text settings of its own, so that it follows its layout's. */
function withPlainBody(shape: XmlElement): XmlElement {
	const paragraphs = childElements(findChild(shape, "p:txBody")).filter(
		({ name }) => name === "a:p",
	);
	const body = [element("a:bodyPr"), element("a:lstStyle"), ...paragraphs];
	return withTextBody(shape, element("p:txBody", {}, body));
}

/** Moves a placeholder into a place of the new layout, whose frame and text styles it follows from then on. */
function movedInto(object: DrawnObject, place: DrawnObject): XmlElement {
	const wasUnplaced = placeholderOf(object.source)?.index === UNPLACED_INDEX;
	const source = withMark(object.source, (mark) => placeholderMark(place.source) ?? mark);
	if (source.name !== "p:sp") return fitToPlace({ ...object, source }, place);
	const placed = withoutElements(source, ({ name }) => name === "a:xfrm");
	// What it kept of the layout it left would hide the styles of this one.
	return wasUnplaced ? withPlainBody(placed) : placed;
}

/** `own` with the attributes that only `inherited` has, and its children where `own` has none. */
function completedBy(own: XmlElement, inherited: XmlElement | undefined): XmlElement {
	return {
		...own,
		attributes: { ...inherited?.attributes, ...own.attributes },
		children: own.children.length === 0 ? (inherited?.children ?? []) : own.children,
	};
}

/** A shape's element with the text settings and list styles that the layout's placeholder `place` gave it as its own. */
function withStylesOf(shape: XmlElement, place: XmlElement): XmlElement {
	const body = textBody(shape);
	const children = childElements(body).map((part) =>
		["a:bodyPr", "a:lstStyle"].includes(part.name)
			? completedBy(part, findChild(place, `p:txBody/${part.name}`))
			: part,
	);
	return withTextBody(shape, withChildren(body, children));
}

/** Leaves a placeholder that the new layout has no place for where it is, looking as it did at its place on the old one. */
export function leftBehind(object: DrawnObject, place: DrawnObject | undefined): XmlElement {
	const source = withMark(object.source, (mark) =>
		withAttribute(mark, "idx", String(UNPLACED_INDEX)),
	);
	const own = withOwnTransform({ ...object, source });
	return own.name === "p:sp" && place !== undefined ? withStylesOf(own, place.source) : own;
}

/** The placeholders of a slide that a new layout finds places for: those with content, and its date, footer and slide number. */
function isKept(object: DrawnObject): boolean {
	return !isEmpty(object) || isFooter({ type: object.placeholder ?? "" });
}

/** The package with another layout for a slide. Placeholders with content move into the layout's of their kind or stay where they are, and empty ones become the layout's. */
export function changeLayout(
	pack: OfficePackage,
	slide: DrawnSlide,
	layout: Layout,
): OfficePackage {
	const placeholders = slide.objects.filter(({ placeholder }) => placeholder !== null);
	const kept = placeholders.filter(isKept);
	const before = placesNow(placeholders, slide.layout);
	const places: LayoutPlaces =
		layout.path === slide.layout.path ? placesNow(kept, layout) : placesOn(kept, layout);
	const removed = new Set(placeholders.filter((object) => isEmpty(object) && !places.has(object)));
	const left = withoutObjects(
		readPart(pack, slide.path),
		new Set([...removed].map(({ source }) => source)),
	);
	const objects = slide.objects.filter((object) => !removed.has(object));
	const filled = withMissingPlaceholders(left, layout, { objects, places });
	const root = kept
		.filter((object) => !removed.has(object))
		.reduce((current, object) => {
			const place = places.get(object);
			const changed =
				place === undefined ? leftBehind(object, before.get(object)) : movedInto(object, place);
			return replaceElement(current, object.source, changed);
		}, filled);
	const related = withRelatedPart(pack, slide.path, { kind: "slideLayout", target: layout.path });
	return withPart(related, slide.path, root);
}
