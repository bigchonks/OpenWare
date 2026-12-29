import { editedHeader } from "./edited-header.ts";
import type { LaidPage } from "./layout.ts";
import { option } from "./options.ts";
import { view } from "./view.ts";

/** How much of a page is left out at its top and at its bottom, in points. */
export interface PageCrop {
	readonly above: number;
	readonly below: number;
}

const WHOLE_PAGE: PageCrop = { above: 0, below: 0 };

/** Whether pages follow each other without their top and bottom margins, which show again while a header or footer is edited. */
export function hidesMargins(): boolean {
	return !option("showWhiteSpace") && view() === "print-layout" && editedHeader() === undefined;
}

/** What is left out of a page as it shows. */
export function pageCrop({
	top,
	bottom,
	height,
}: Pick<LaidPage, "top" | "bottom" | "height">): PageCrop {
	return hidesMargins() ? { above: top, below: height - bottom } : WHOLE_PAGE;
}
