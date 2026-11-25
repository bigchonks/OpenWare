import type { Commands } from "../../model/commands.ts";
import { changePages, pages } from "../../model/document.ts";
import { selected } from "../../model/selection.ts";
import { turned } from "./logic/turned.ts";

/** Whether a page is selected to rotate. */
export function canRotate(): boolean {
	return selected().size > 0;
}

/** Turns the selected pages by `degrees` clockwise, or counterclockwise when it is negative. */
export function turnSelected(degrees: number): void {
	changePages(turned(pages(), selected(), degrees));
}

/** Rotate left and Rotate right, for the headless session. */
export const commands: Commands = {
	"pages.rotate-left": { run: () => turnSelected(-90), enabled: canRotate },
	"pages.rotate-right": { run: () => turnSelected(90), enabled: canRotate },
};
