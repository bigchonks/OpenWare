import { changeSlides, currentSlide, documentPackage } from "./document.ts";
import type { DrawnObject } from "./objects.ts";
import { type OfficePackage, readPart } from "./package.ts";
import { withSlideRoot } from "./slide-root.ts";
import { replaceElements, type XmlElement } from "./xml.ts";

/** Changes the elements of objects of the current slide, each given in one of `items`, in one change to the presentation. `from` is the presentation with parts that the change needs added to it, and `finish` makes what else follows from the change on the slide. */
export function changeObjects<Item extends { readonly object: DrawnObject }>(
	items: readonly Item[],
	change: (source: XmlElement, item: Item) => XmlElement,
	from: OfficePackage | null = documentPackage(),
	finish: (root: XmlElement) => XmlElement = (root) => root,
): void {
	const [pack, slide] = [from, currentSlide()];
	if (pack === null || slide === undefined || items.length === 0) return;
	const changed = items.map((item) => {
		const { source } = item.object;
		return [source, change(source, item)] as const;
	});
	const root = replaceElements(readPart(pack, slide.path), new Map(changed));
	changeSlides(withSlideRoot(pack, slide.path, finish(root)));
}

/** Changes the element of each object in a list, in one change to the presentation, or to `from`, which has parts added that the change needs. */
export function changeEach(
	objects: readonly DrawnObject[],
	change: (source: XmlElement, object: DrawnObject) => XmlElement,
	from?: OfficePackage,
): void {
	const items = objects.map((object) => ({ object }));
	changeObjects(items, (source, { object }) => change(source, object), from);
}
