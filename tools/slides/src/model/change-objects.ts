import { changeSlides, currentSlide, documentPackage } from "./document.ts";
import type { DrawnObject } from "./objects.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { replaceElement, type XmlElement } from "./xml.ts";

/** Changes the elements of objects of the current slide, each given in one of `items`, in one change to the presentation. `from` is the presentation with parts that the change needs added to it, and `finish` makes what else follows from the change on the slide. */
export function changeObjects<Item extends { readonly object: DrawnObject }>(
	items: readonly Item[],
	change: (source: XmlElement, item: Item) => XmlElement,
	from: OfficePackage | null = documentPackage(),
	finish: (root: XmlElement) => XmlElement = (root) => root,
): void {
	const [pack, slide] = [from, currentSlide()];
	if (pack === null || slide === undefined || items.length === 0) return;
	const root = items.reduce(
		(current, item) => {
			const { source } = item.object;
			return replaceElement(current, source, change(source, item));
		},
		readPart(pack, slide.path),
	);
	changeSlides(withPart(pack, slide.path, finish(root)));
}
