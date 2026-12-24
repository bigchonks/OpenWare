import { copyPart, type PartOrigin } from "./copy-parts.ts";
import { withNotesMaster } from "./notes-master.ts";
import { type OfficePackage, relatedPart } from "./package.ts";
import { type Layout, mainPart, readPresentation } from "./presentation.ts";
import { listSlide } from "./slide-list.ts";

/** Where slides are copied from. */
interface SlideOrigin extends PartOrigin {
	/** The layouts that slides of another presentation take theirs from, by name. */
	readonly layouts: readonly Layout[];
}

/** The path of the layout that the copy of a slide has: the slide's own, or in another presentation the one of its name, or else of its kind. */
function layoutFor(
	pack: OfficePackage,
	{ pack: from, isSame, layouts }: SlideOrigin,
	own: string,
): string {
	const isLayout = (path: string) =>
		readPresentation(pack).masters.some((master) =>
			master.layouts.some((layout) => layout.path === path),
		);
	if (isSame && isLayout(own)) return own;
	const named = readPresentation(from)
		.masters.flatMap((master) => master.layouts)
		.find((layout) => layout.path === own);
	const chosen =
		layouts.find(({ name }) => name === named?.name) ??
		layouts.find(({ type }) => type === named?.type) ??
		layouts[0];
	return chosen?.path ?? own;
}

/** Adds a copy of the slide part at `source` with the parts that belong to it. Gives its path too. */
function copySlide(
	start: OfficePackage,
	origin: SlideOrigin,
	source: string,
): { pack: OfficePackage; path: string } {
	const from = origin.pack;
	const layout = relatedPart(from, source, "slideLayout") ?? "";
	const substitutes = new Map([[layout, layoutFor(start, origin, layout)]]);
	const notesMaster = relatedPart(from, mainPart(from), "notesMaster");
	const hasNotes = relatedPart(from, source, "notesSlide") !== undefined;
	if (notesMaster === undefined || !hasNotes) return copyPart(start, origin, source, substitutes);
	const master = withNotesMaster(start);
	return copyPart(master.pack, origin, source, substitutes.set(notesMaster, master.path));
}

/** Copies the slides at `sources`, of this presentation unless `origin` tells another, so that the first copy is at `index`, counting from 0. Gives the copies' paths too, in order. */
export function copySlides(
	start: OfficePackage,
	sources: readonly string[],
	index: number,
	origin: SlideOrigin = { pack: start, isSame: true, layouts: [] },
): { pack: OfficePackage; paths: string[] } {
	let pack = start;
	const paths: string[] = [];
	for (const source of sources) {
		const copied = copySlide(pack, origin, source);
		pack = listSlide(copied.pack, copied.path, index + paths.length);
		paths.push(copied.path);
	}
	return { pack, paths };
}
