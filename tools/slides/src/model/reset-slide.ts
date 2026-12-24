import { fitToPlace } from "./fit-to-place.ts";
import { placesNow } from "./layout-places.ts";
import { withMissingPlaceholders } from "./missing-placeholders.ts";
import type { DrawnObject } from "./objects.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import type { DrawnSlide } from "./presentation.ts";
import { childElements, element, replaceElement, withChildren, type XmlElement } from "./xml.ts";

/** What a run's properties say besides how it looks: its language, and where its links lead. */
const RUN_ATTRIBUTES: readonly string[] = ["lang", "altLang"];
const RUN_LINKS: readonly string[] = ["a:hlinkClick", "a:hlinkMouseOver"];

/** The attributes of an element that are named, without the others. */
function onlyAttributes({ attributes }: XmlElement, names: readonly string[]) {
	return Object.fromEntries(Object.entries(attributes).filter(([name]) => names.includes(name)));
}

/** A paragraph, or a run of one, without the formatting it has of its own. Its list level stays. */
function withoutFormatting(part: XmlElement): XmlElement {
	const children = childElements(part).map((child) => {
		switch (child.name) {
			case "a:rPr":
			case "a:endParaRPr": {
				const links = childElements(child).filter(({ name }) => RUN_LINKS.includes(name));
				return element(child.name, onlyAttributes(child, RUN_ATTRIBUTES), links);
			}
			case "a:pPr":
				return element("a:pPr", onlyAttributes(child, ["lvl"]));
			case "a:r":
			case "a:br":
			case "a:fld":
				return withoutFormatting(child);
			default:
				return child;
		}
	});
	return withChildren(part, children);
}

/** A text body whose settings, list styles and paragraphs follow the layout's again. */
function resetBody(body: XmlElement): XmlElement {
	const children = childElements(body).map((part) =>
		part.name === "a:p" ? withoutFormatting(part) : element(part.name),
	);
	return withChildren(body, children);
}

/** A placeholder's element with the position, size and formatting of its place on the layout. */
function resetPlaceholder(object: DrawnObject, place: DrawnObject): XmlElement {
	const { source } = object;
	if (source.name !== "p:sp") return fitToPlace(object, place);
	const children = childElements(source).flatMap((part) => {
		if (part.name === "p:style") return [];
		if (part.name === "p:spPr") return [element("p:spPr")];
		return [part.name === "p:txBody" ? resetBody(part) : part];
	});
	return withChildren(source, children);
}

/** The package with a slide's placeholders as its layout has them, keeping their text. Those that the slide lacks come back empty. */
export function resetSlide(pack: OfficePackage, slide: DrawnSlide): OfficePackage {
	const { objects, layout, path } = slide;
	const places = placesNow(objects, layout);
	const filled = withMissingPlaceholders(readPart(pack, path), layout, { objects, places });
	const root = [...places].reduce(
		(current, [object, place]) =>
			replaceElement(current, object.source, resetPlaceholder(object, place)),
		filled,
	);
	return withPart(pack, path, root);
}
