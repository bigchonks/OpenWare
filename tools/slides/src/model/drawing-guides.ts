import type { SlidesGuide } from "@openware/tool-sdk/headless";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { mainPart } from "./presentation.ts";
import { slideViewPart, withSlideView } from "./slide-view-part.ts";
import { viewProperties, withViewProperties } from "./view.ts";
import {
	booleanAttribute,
	childElements,
	childrenNamed,
	element,
	findChild,
	numberAttribute,
	withoutElements,
	type XmlElement,
} from "./xml.ts";

/** Files hold the places of guides in eighths of a point. */
const UNITS_PER_POINT = 8;

/** The most guides that a presentation can have. A file with more shows the first of them. */
export const MOST_GUIDES = 100;

/** The extension of p:presentation that PowerPoint keeps guides in since 2013, instead of in the view properties. */
const EXTENSION = "{EFAFB233-063F-42B5-8137-9DF3F51BA10A}";

/** The drawing guides of a presentation. */
export interface DrawingGuides {
	/** Whether they show over the slide. */
	readonly shown: boolean;
	/** In the order they were added. */
	readonly guides: readonly SlidesGuide[];
}

/** A place across or down the slide as near as a file can hold it, in points. */
export function guidePlace(points: number): number {
	return Math.round(points * UNITS_PER_POINT) / UNITS_PER_POINT;
}

function isGuideExtension({ name, attributes }: XmlElement): boolean {
	return name === "p:ext" && attributes.uri?.toUpperCase() === EXTENSION;
}

/** The guides that PowerPoint's own list holds, or none where the file has no such list. */
function extensionGuides(pack: OfficePackage): XmlElement[] {
	const extensions = childElements(findChild(readPart(pack, mainPart(pack)), "p:extLst"));
	const list = findChild(extensions.find(isGuideExtension), "p15:sldGuideLst");
	return childrenNamed(list, "p15:guide");
}

function readGuide(guide: XmlElement): SlidesGuide {
	return {
		orientation: guide.attributes.orient === "horz" ? "horizontal" : "vertical",
		position: numberAttribute(guide, "pos", 0) / UNITS_PER_POINT,
	};
}

function guideElement({ orientation, position }: SlidesGuide): XmlElement {
	const orient = orientation === "horizontal" ? "horz" : "vert";
	return element("p:guide", { orient, pos: Math.round(position * UNITS_PER_POINT) });
}

/** The drawing guides of a presentation. */
export function guidesOf(pack: OfficePackage): DrawingGuides {
	const slideView = slideViewPart(viewProperties(pack));
	const own = extensionGuides(pack);
	const listed =
		own.length > 0 ? own : childrenNamed(findChild(slideView, "p:guideLst"), "p:guide");
	return {
		shown: booleanAttribute(slideView, "showGuides") ?? false,
		guides: listed.slice(0, MOST_GUIDES).map(readGuide),
	};
}

/** The package without PowerPoint's own list of guides, which would hide those of the view properties. */
function withoutExtension(pack: OfficePackage): OfficePackage {
	const path = mainPart(pack);
	const root = readPart(pack, path);
	const changed = withoutElements(root, isGuideExtension);
	return changed === root ? pack : withPart(pack, path, changed);
}

/** The package with other drawing guides, which are then in its view properties alone. */
export function withGuides(pack: OfficePackage, { shown, guides }: DrawingGuides): OfficePackage {
	return withViewProperties(withoutExtension(pack), (properties) =>
		withSlideView(properties, {
			attributes: { showGuides: shown ? "1" : "0" },
			guides: guides.map(guideElement),
		}),
	);
}
