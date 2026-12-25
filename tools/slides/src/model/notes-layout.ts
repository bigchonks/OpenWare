import { type OfficePackage, readPart, relatedPart, withPart } from "./package.ts";
import { type Box, withScaledObjects } from "./scale-objects.ts";
import { emuOf } from "./units.ts";
import { findChild, type XmlElement } from "./xml.ts";

/** The width and height of a page or slide, in EMU. */
interface PageSize {
	readonly cx: number;
	readonly cy: number;
}

/** A size in points as one in EMU. */
export function pageSize({ width, height }: { width: number; height: number }): PageSize {
	return { cx: emuOf(width), cy: emuOf(height) };
}

/** What a notes page is laid out for. */
export interface NotesLayout {
	/** The size that its objects are placed for now. */
	readonly from: PageSize;
	readonly page: PageSize;
	readonly slide: PageSize;
}

/** The room for the slide's picture as shares of a notes page. The picture stands on its lower edge, above the notes. */
const PICTURE_ROOM = { left: 0.1, top: 0.075, width: 0.8, height: 0.3875 };

/** Where the slide's picture lies on a notes page: as large as fits in its room. */
function pictureBox({ page, slide }: NotesLayout): Box {
	const room = { cx: page.cx * PICTURE_ROOM.width, cy: page.cy * PICTURE_ROOM.height };
	const scale = Math.min(room.cx / slide.cx, room.cy / slide.cy);
	const [cx, cy] = [slide.cx * scale, slide.cy * scale];
	return {
		x: page.cx * PICTURE_ROOM.left + (room.cx - cx) / 2,
		y: page.cy * PICTURE_ROOM.top + room.cy - cy,
		cx,
		cy,
	};
}

function isSlidePicture(object: XmlElement): boolean {
	return findChild(object, "p:nvSpPr/p:nvPr/p:ph")?.attributes.type === "sldImg";
}

/** The root element of a notes page or its master, laid out for the size of the page and the shape of the slides. */
export function withNotesLayout(root: XmlElement, layout: NotesLayout): XmlElement {
	const { from, page } = layout;
	const scaling = { across: page.cx / from.cx, down: page.cy / from.cy, left: 0, top: 0 };
	return withScaledObjects(root, scaling, (object) =>
		isSlidePicture(object) ? pictureBox(layout) : undefined,
	);
}

/** The package with its notes master, its handout master and the notes pages of the slides at `slides` laid out anew. */
export function withNotesPages(
	start: OfficePackage,
	main: string,
	{ slides, layout }: { readonly slides: readonly string[]; readonly layout: NotesLayout },
): OfficePackage {
	const paths = [
		relatedPart(start, main, "notesMaster"),
		relatedPart(start, main, "handoutMaster"),
		...slides.map((slide) => relatedPart(start, slide, "notesSlide")),
	];
	return paths.reduce<OfficePackage>(
		(pack, path) =>
			path === undefined
				? pack
				: withPart(pack, path, withNotesLayout(readPart(pack, path), layout)),
		start,
	);
}
