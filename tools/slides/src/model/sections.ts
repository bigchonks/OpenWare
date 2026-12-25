import {
	childElements,
	childrenNamed,
	element,
	findChild,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** A named run of slides. Those of a presentation follow each other, and hold each of its slides once. */
export interface Section {
	/** Its GUID in braces, which stays while its name or its slides change. */
	readonly id: string;
	readonly name: string;
	/** The positions of its slides, from 1, in order. */
	readonly slides: readonly number[];
	/** What else its element in the file holds, which Slides keeps as it is. */
	readonly others: readonly XmlElement[];
}

/** The extension of p:presentation that PowerPoint keeps the sections in. */
const EXTENSION = "{521415D9-36F7-43E2-AB2F-B90AF26B5E84}";
const NAMESPACE = "http://schemas.microsoft.com/office/powerpoint/2010/main";

const NONE: ReadonlySet<string> = new Set();

function isSectionList({ attributes }: XmlElement): boolean {
	return attributes.uri?.toUpperCase() === EXTENSION;
}

function extensionsOf(root: XmlElement): XmlElement[] {
	return childElements(findChild(root, "p:extLst"));
}

/** The ids of the slides that a list such as p:sldIdLst names, in order. */
function listedIds(list: XmlElement | undefined): string[] {
	return childElements(list).map((each) => each.attributes.id ?? "");
}

/** The elements of the sections, as the file lists them. */
function sectionElements(root: XmlElement): XmlElement[] {
	const list = findChild(extensionsOf(root).find(isSectionList), "p14:sectionLst");
	return childrenNamed(list, "p14:section");
}

/** The place of the section that the first slide of `ids` in a list and not `moved` is in, or the last place there can be. */
function nextPlace(
	ids: readonly string[],
	places: ReadonlyMap<string, number>,
	moved: ReadonlySet<string>,
): number {
	const next = ids.find((id) => places.has(id) && !moved.has(id));
	return places.get(next ?? "") ?? Number.POSITIVE_INFINITY;
}

/**
 * The place, from 0, of the section that each of the slides `ids` is in. One that no section lists
 * joins the slide before it. One of those `moved` stays in its section where that is still beside
 * it, and else joins the nearest one, so that the sections stay in one piece each.
 */
function sectionPlaces(
	ids: readonly string[],
	places: ReadonlyMap<string, number>,
	moved: ReadonlySet<string>,
): number[] {
	let before = 0;
	return ids.map((id, index) => {
		const own = places.get(id) ?? before;
		const most = moved.has(id) ? nextPlace(ids.slice(index + 1), places, moved) : own;
		before = Math.max(before, Math.min(own, most));
		return before;
	});
}

/** The sections of a p:presentation, none where it has no list of them. `moved` holds the ids of slides that were put elsewhere since the list was written. */
export function readSections(root: XmlElement, moved: ReadonlySet<string> = NONE): Section[] {
	const elements = sectionElements(root);
	if (elements.length === 0) return [];
	const listed = elements.flatMap((section, place) =>
		listedIds(findChild(section, "p14:sldIdLst")).map((id) => [id, place] as const),
	);
	const ids = listedIds(findChild(root, "p:sldIdLst"));
	const places = sectionPlaces(ids, new Map(listed), moved);
	return elements.map((section, place) => ({
		id: section.attributes.id ?? "",
		name: section.attributes.name ?? "",
		slides: places.flatMap((each, index) => (each === place ? [index + 1] : [])),
		others: childElements(section).filter((each) => each.name !== "p14:sldIdLst"),
	}));
}

function sectionElement({ id, name, slides, others }: Section, ids: readonly string[]): XmlElement {
	const entries = slides.map((position) => element("p14:sldId", { id: ids[position - 1] }));
	return element("p14:section", { name, id }, [element("p14:sldIdLst", {}, entries), ...others]);
}

/** A p:presentation with `sections` as its own, or without a list of them when there are none. */
export function withSections(root: XmlElement, sections: readonly Section[]): XmlElement {
	const ids = listedIds(findChild(root, "p:sldIdLst"));
	const list = element(
		"p14:sectionLst",
		{ "xmlns:p14": NAMESPACE },
		sections.map((section) => sectionElement(section, ids)),
	);
	const own = sections.length === 0 ? [] : [element("p:ext", { uri: EXTENSION }, [list])];
	const extensions = [...extensionsOf(root).filter((each) => !isSectionList(each)), ...own];
	const others = childElements(root).filter((each) => each.name !== "p:extLst");
	const last = extensions.length === 0 ? [] : [element("p:extLst", {}, extensions)];
	return withChildren(root, [...others, ...last]);
}
