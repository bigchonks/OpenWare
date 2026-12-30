import { type OfficePackage, readPart, relateParts, relationshipsOf, withPart } from "./package.ts";
import { mainPart } from "./presentation.ts";
import { randomNumber } from "./random-number.ts";
import { readSections, type Section, withSections } from "./sections.ts";
import {
	childElements,
	element,
	findChild,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** The lowest id p:sldId allows. */
const FIRST_SLIDE_ID = 256;

/** The elements that come before p:sldIdLst in p:presentation. */
const BEFORE_SLIDES: ReadonlySet<string> = new Set([
	"p:sldMasterIdLst",
	"p:notesMasterIdLst",
	"p:handoutMasterIdLst",
]);

/** A slide as the main part lists it. */
interface SlideEntry {
	/** The path of the slide's part. */
	readonly path: string;
	/** Its p:sldId. */
	readonly entry: XmlElement;
}

/** The main part's list of slides, in order. */
export function slideEntries(pack: OfficePackage): SlideEntry[] {
	const main = mainPart(pack);
	const targets = new Map(relationshipsOf(pack, main).map((each) => [each.id, each.target]));
	return childElements(findChild(readPart(pack, main), "p:sldIdLst")).map((entry) => ({
		entry,
		path: targets.get(entry.attributes["r:id"] ?? "") ?? "",
	}));
}

/** A p:presentation with `entries` as its list of slides. */
function withEntries(root: XmlElement, entries: readonly XmlElement[]): XmlElement {
	const others = childElements(root).filter((each) => each.name !== "p:sldIdLst");
	const place = others.filter((each) => BEFORE_SLIDES.has(each.name)).length;
	const list = element("p:sldIdLst", {}, entries);
	return withChildren(root, others.toSpliced(place, 0, list));
}

/** The package with `entries` as the main part's list of slides, and its sections holding them. `moved` holds the ids of those that were moved. */
function withSlideEntries(
	pack: OfficePackage,
	entries: readonly XmlElement[],
	moved?: ReadonlySet<string>,
): OfficePackage {
	const main = mainPart(pack);
	const root = withEntries(readPart(pack, main), entries);
	return withPart(pack, main, withSections(root, readSections(root, moved)));
}

/** Lists the slide part at `path`, new to the package, as the slide at `index`, counting from 0. */
export function listSlide(start: OfficePackage, path: string, index: number): OfficePackage {
	const entries = slideEntries(start).map((each) => each.entry);
	const ids = new Set(entries.map((entry) => numberAttribute(entry, "id", 0)));
	const id = randomNumber({ least: FIRST_SLIDE_ID }, (number) => ids.has(number));
	const related = relateParts(start, mainPart(start), "slide", path);
	const added = element("p:sldId", { id, "r:id": related.id });
	return withSlideEntries(related.pack, entries.toSpliced(index, 0, added));
}

/** The package with its slides in the order of `paths`, which names each of them. Those at `moved` were moved, and the others made room. */
export function orderSlides(
	pack: OfficePackage,
	paths: readonly string[],
	moved: ReadonlySet<string>,
): OfficePackage {
	const places = new Map(paths.map((path, index) => [path, index]));
	const placeOf = ({ path }: SlideEntry) => places.get(path) ?? paths.length;
	const ordered = slideEntries(pack).sort((a, b) => placeOf(a) - placeOf(b));
	const movedEntries = ordered.filter((each) => moved.has(each.path));
	return withSlideEntries(
		pack,
		ordered.map((each) => each.entry),
		new Set(movedEntries.map((each) => each.entry.attributes.id ?? "")),
	);
}

/** The package with `sections` in place of its own, and its slides in the order that they hold them. */
export function arrangeSections(pack: OfficePackage, sections: readonly Section[]): OfficePackage {
	const entries = slideEntries(pack).map((each) => each.entry);
	const main = mainPart(pack);
	const listed = withPart(pack, main, withSections(readPart(pack, main), sections));
	if (sections.length === 0) return listed;
	const positions = sections.flatMap((section) => section.slides);
	return withSlideEntries(
		listed,
		positions.flatMap((position) => entries[position - 1] ?? []),
	);
}
