import { type DrawnObject, readObjects } from "./objects.ts";
import { findPart, imagesOf, type OfficePackage, readPart, relatedPart } from "./package.ts";
import { mainPart } from "./presentation.ts";
import { shownFooters } from "./shown-footers.ts";
import { withCurrentDates } from "./text-field.ts";
import { readTheme } from "./theme.ts";
import { findChild } from "./xml.ts";

/** The headers and footers of the handout page with a number: those that the handout master is set to show, or none where nothing was set. */
export function handoutFooters(pack: OfficePackage, page: number): DrawnObject[] {
	const path = relatedPart(pack, mainPart(pack), "handoutMaster") ?? "";
	const master = findPart(pack, path);
	const shown = shownFooters(master) ?? [];
	const themePath = relatedPart(pack, path, "theme");
	if (master === undefined || themePath === undefined || shown.length === 0) return [];
	const objects = readObjects({
		root: withCurrentDates(master),
		layout: undefined,
		master: undefined,
		context: {
			theme: readTheme(readPart(pack, themePath)),
			map: findChild(master, "p:clrMap")?.attributes ?? {},
			images: imagesOf(pack, path),
		},
		textStyles: undefined,
		defaultStyle: findChild(readPart(pack, mainPart(pack)), "p:defaultTextStyle"),
		number: page,
	});
	return objects.filter(({ placeholder }) => shown.some((type) => type === placeholder));
}
