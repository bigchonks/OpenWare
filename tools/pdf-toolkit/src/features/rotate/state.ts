import { type Commands, pageAction } from "../../model/command.ts";
import { updateSelected } from "../../model/document.ts";
import { turn } from "./logic/turn.ts";

function rotateSelected(delta: number) {
	return pageAction(() =>
		updateSelected((page) => ({ ...page, rotation: turn(page.rotation, delta) })),
	);
}

/** Turning the selected pages a quarter turn either way. */
export const commands: Commands = {
	"pages.rotate-left": rotateSelected(-90),
	"pages.rotate-right": rotateSelected(90),
};
