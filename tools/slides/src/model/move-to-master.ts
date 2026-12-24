import { leftBehind, withMark } from "./change-layout.ts";
import { copyLayout, type NewMaster } from "./change-masters.ts";
import { placesNow, placesOn } from "./layout-places.ts";
import type { DrawnObject } from "./objects.ts";
import { type OfficePackage, readPart, withPart, withRelatedPart } from "./package.ts";
import { placeholderMark } from "./placeholder.ts";
import { type DrawnSlide, type Layout, readPresentation } from "./presentation.ts";
import { isSameElement, replaceElement, type XmlElement } from "./xml.ts";

/** A placeholder following another layout's `place`, with everything else as it is. */
function inPlace({ source }: DrawnObject, place: DrawnObject): XmlElement {
	const mark = placeholderMark(place.source);
	return withMark(source, (own) => {
		return mark === undefined || isSameElement(own, mark) ? own : mark;
	});
}

/** The package with a slide on a layout of another master that stands for its own. What the slide has of its own stays, and its placeholders follow the ones that stand for theirs. */
function followLayout(pack: OfficePackage, slide: DrawnSlide, layout: Layout): OfficePackage {
	const places = placesNow(slide.objects, slide.layout);
	const before = slide.layout.objects.filter(({ placeholder }) => placeholder !== null);
	const after = placesOn(before, layout);
	const root = [...places].reduce(
		(current, [object, place]) => {
			const next = after.get(place);
			const changed = next === undefined ? leftBehind(object, place) : inPlace(object, next);
			return replaceElement(current, object.source, changed);
		},
		readPart(pack, slide.path),
	);
	const related = withRelatedPart(pack, slide.path, { kind: "slideLayout", target: layout.path });
	return withPart(related, slide.path, root);
}

/** Finds the layouts of the new master that stand for those of the slides: the one of the same name, or else a copy of the slide's own that it is given. */
function layoutsFor(
	start: OfficePackage,
	slides: readonly DrawnSlide[],
	master: NewMaster,
): { pack: OfficePackage; layouts: ReadonlyMap<string, string> } {
	const own = readPresentation(start).masters.find((each) => each.path === master.path)?.layouts;
	const layouts = new Map(master.layouts);
	let pack = start;
	for (const { layout, master: from } of slides) {
		if (layouts.has(layout.path)) continue;
		const known = own?.find((each) => each.name === layout.name)?.path;
		const copied =
			known === undefined
				? copyLayout(pack, layout.path, { from: from.path, to: master.path })
				: { pack, path: known };
		pack = copied.pack;
		layouts.set(layout.path, copied.path);
	}
	return { pack, layouts };
}

/** The package with `slides` on a new slide master. They keep their layouts by name, their text and the formatting set on them. */
export function moveToMaster(
	start: OfficePackage,
	slides: readonly DrawnSlide[],
	master: NewMaster,
): OfficePackage {
	const { pack, layouts } = layoutsFor(start, slides, master);
	const drawn = readPresentation(pack).masters.find((each) => each.path === master.path);
	const byPath = new Map(drawn?.layouts.map((layout) => [layout.path, layout]));
	return slides.reduce((current, slide) => {
		const layout = byPath.get(layouts.get(slide.layout.path) ?? "");
		return layout === undefined ? current : followLayout(current, slide, layout);
	}, pack);
}
