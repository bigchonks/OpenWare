import { type OfficePackage, readPart, relateParts, relationshipsOf, withPart } from "./package.ts";
import { mainPart } from "./presentation.ts";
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

/** The package with `entries` as the main part's list of slides. */
function withSlideEntries(pack: OfficePackage, entries: readonly XmlElement[]): OfficePackage {
	const main = mainPart(pack);
	const root = readPart(pack, main);
	const others = childElements(root).filter((each) => each.name !== "p:sldIdLst");
	const place = others.filter((each) => BEFORE_SLIDES.has(each.name)).length;
	const list = element("p:sldIdLst", {}, entries);
	return withPart(pack, main, withChildren(root, others.toSpliced(place, 0, list)));
}

/** Lists the slide part at `path`, new to the package, as the slide at `index`, counting from 0. */
export function listSlide(start: OfficePackage, path: string, index: number): OfficePackage {
	const entries = slideEntries(start).map((each) => each.entry);
	const ids = entries.map((entry) => numberAttribute(entry, "id", FIRST_SLIDE_ID));
	const id = Math.max(FIRST_SLIDE_ID - 1, ...ids) + 1;
	const related = relateParts(start, mainPart(start), "slide", path);
	const added = element("p:sldId", { id, "r:id": related.id });
	return withSlideEntries(related.pack, entries.toSpliced(index, 0, added));
}

/** The package with its slides in the order of `paths`, which names each of them. */
export function orderSlides(pack: OfficePackage, paths: readonly string[]): OfficePackage {
	const places = new Map(paths.map((path, index) => [path, index]));
	const placeOf = ({ path }: SlideEntry) => places.get(path) ?? paths.length;
	const ordered = slideEntries(pack).sort((a, b) => placeOf(a) - placeOf(b));
	return withSlideEntries(
		pack,
		ordered.map((each) => each.entry),
	);
}
