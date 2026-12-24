import type { DrawingContext } from "./colour.ts";
import { type DrawnFill, NO_FILL, readBackground } from "./fill.ts";
import { type DrawnObject, readObjects, type Sheet } from "./objects.ts";
import {
	findPart,
	imagesOf,
	type OfficePackage,
	relatedPart,
	relationshipsPath,
} from "./package.ts";
import { readOnce } from "./read-once.ts";
import { showsNumber } from "./shows-number.ts";
import { readTheme, type Theme } from "./theme.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** A slide's notes page, laid out as its notes master says. */
export interface NotesPage {
	/** Its placeholders and other objects, back to front. */
	readonly objects: readonly DrawnObject[];
	/** The notes master's own objects, which every notes page shows behind its own. */
	readonly behind: readonly DrawnObject[];
	readonly background: DrawnFill;
	/** What gives its text its colours: its notes master, or the page itself where it has none. */
	readonly master: { readonly root: XmlElement; readonly theme: Theme };
}

interface NotesPlace {
	/** The slide's position, from 1. */
	readonly number: number;
	/** The presentation's p:defaultTextStyle. */
	readonly defaultStyle: XmlElement | undefined;
	/** The theme and colour map of the slide's master, for a page without a notes master of its own. */
	readonly usual: Pick<DrawingContext, "theme" | "map">;
}

/** A notes page's part and its notes master's, with what both are read against. */
interface NotesParts {
	readonly pack: OfficePackage;
	readonly path: string;
	readonly root: XmlElement;
	readonly masterPath: string;
	readonly master: XmlElement | undefined;
	readonly theme: Theme;
	readonly map: DrawingContext["map"];
}

/** The p:notesStyle of a notes master as a slide master's text styles: notes have one style for all text. */
function notesStyles(master: XmlElement | undefined): XmlElement | undefined {
	const style = findChild(master, "p:notesStyle");
	if (style === undefined) return undefined;
	const names = ["p:bodyStyle", "p:otherStyle"];
	return element(
		"p:txStyles",
		{},
		names.map((name) => ({ ...style, name })),
	);
}

function readParts(
	parts: NotesParts,
	defaultStyle: XmlElement | undefined,
	number: number,
): NotesPage {
	const { pack, path, root, masterPath, master, theme, map } = parts;
	const context = { theme, map, images: imagesOf(pack, path) };
	const masterContext = { theme, map, images: imagesOf(pack, masterPath) };
	const shared = {
		layout: undefined,
		textStyles: notesStyles(master),
		defaultStyle,
		number,
	};
	const page: Sheet = { ...shared, root, master, context };
	const behind: DrawnObject[] =
		master === undefined
			? []
			: readObjects({ ...shared, root: master, master: undefined, context: masterContext });
	const masterBackground = master && readBackground(master, masterContext);
	return {
		objects: readObjects(page),
		behind: behind.filter((object) => object.placeholder === null),
		background: readBackground(root, context) ?? masterBackground ?? NO_FILL,
		master: { root: master ?? root, theme },
	};
}

/** Reads the notes page of the slide at `slidePath`, or gives null while it has none. */
export function readNotesPage(
	pack: OfficePackage,
	slidePath: string,
	{ number: position, defaultStyle, usual }: NotesPlace,
): NotesPage | null {
	const path = relatedPart(pack, slidePath, "notesSlide") ?? "";
	const root = findPart(pack, path);
	if (root === undefined) return null;
	const masterPath = relatedPart(pack, path, "notesMaster") ?? "";
	const master = findPart(pack, masterPath);
	const themePart = findPart(pack, relatedPart(pack, masterPath, "theme") ?? "");
	const theme = themePart === undefined ? usual.theme : readTheme(themePart);
	const map = findChild(master, "p:clrMap")?.attributes ?? usual.map;
	const number = showsNumber(root) ? position : 0;
	const relationships = findPart(pack, relationshipsPath(path));
	return readOnce({ path, root }, [master, theme, map, defaultStyle, relationships, number], () =>
		readParts({ pack, path, root, masterPath, master, theme, map }, defaultStyle, number),
	);
}

/** The placeholder of a notes page that holds the notes. */
export function notesBody(page: NotesPage | null | undefined): DrawnObject | undefined {
	return page?.objects.find((object) => object.placeholder === "body");
}
