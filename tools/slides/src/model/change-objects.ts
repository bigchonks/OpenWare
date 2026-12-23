import { changeSlides, currentSlide, documentPackage } from "./document.ts";
import type { DrawnObject } from "./objects.ts";
import { readPart, withPart } from "./package.ts";
import { replaceElement, type XmlElement } from "./xml.ts";

/** Changes the elements of objects of the current slide, each given in one of `items`, in one change to the presentation. */
export function changeObjects<Item extends { readonly object: DrawnObject }>(
	items: readonly Item[],
	change: (source: XmlElement, item: Item) => XmlElement,
): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined || items.length === 0) return;
	const root = items.reduce(
		(current, item) => {
			const { source } = item.object;
			return replaceElement(current, source, change(source, item));
		},
		readPart(pack, slide.path),
	);
	changeSlides(withPart(pack, slide.path, root));
}
