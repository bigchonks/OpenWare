import type { OfficePackage } from "./package.ts";
import { isOn } from "./properties.ts";
import { switchSetting } from "./settings.ts";
import { findChild, type XmlElement } from "./xml.ts";

/** How the pages of a document go together, as Page Setup names it. */
export const MULTIPLE_PAGES = [
	"Normal",
	"Mirror margins",
	"2 pages per sheet",
	"Book fold",
] as const;

export type MultiplePages = (typeof MULTIPLE_PAGES)[number];

/** The setting that each is written as, the one that goes before the others first. */
const SETTINGS = [
	["Book fold", "w:bookFoldPrinting"],
	["2 pages per sheet", "w:printTwoOnOne"],
	["Mirror margins", "w:mirrorMargins"],
] as const;

interface Size {
	readonly width: number;
	readonly height: number;
}

/** Which way the pages of a section stand, and how they go together. */
interface PagePlan {
	readonly isLandscape: boolean;
	readonly multiplePages: MultiplePages;
}

/** How the pages of a document with some settings go together. */
export function readMultiplePages(settings: XmlElement | undefined): MultiplePages {
	const found = SETTINGS.find(([, name]) => isOn(findChild(settings, name)));
	return found?.[0] ?? "Normal";
}

/** The package with the pages of the document at `main` going together another way. */
export function withMultiplePages(
	pack: OfficePackage,
	main: string,
	multiplePages: MultiplePages,
): OfficePackage {
	return SETTINGS.reduce(
		(changed, [each, name]) => switchSetting(changed, main, { name, on: each === multiplePages }),
		pack,
	);
}

/** Whether two pages stand on each sheet of paper. */
export function sharesSheet(multiplePages: MultiplePages): boolean {
	return multiplePages === "2 pages per sheet" || multiplePages === "Book fold";
}

/** Whether the pages lie open in pairs, their left margins being the inside ones. */
export function facesPages(multiplePages: MultiplePages): boolean {
	return multiplePages === "Mirror margins" || multiplePages === "Book fold";
}

/** The page that stands on a sheet of paper: all of it, or half of it cut across its longer side. */
export function pageOn({ width, height }: Size, { isLandscape, multiplePages }: PagePlan): Size {
	if (!sharesSheet(multiplePages)) return { width, height };
	return isLandscape ? { width: width / 2, height } : { width, height: height / 2 };
}

/** The sheet of paper that a page stands on. */
export function sheetOf({ width, height }: Size, { isLandscape, multiplePages }: PagePlan): Size {
	if (!sharesSheet(multiplePages)) return { width, height };
	return isLandscape ? { width: width * 2, height } : { width, height: height * 2 };
}
