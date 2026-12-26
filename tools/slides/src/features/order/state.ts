import { changeDrawingOrder } from "../../model/change-drawing-order.ts";
import type { Command, Commands } from "../../model/command.ts";
import { selectedObjects } from "../../model/object-selection.ts";
import { chosenShape } from "../../model/objects.ts";
import { movedInOrder, type OrderMove } from "./logic/moved-in-order.ts";

/** Moves the selected objects in the drawing order of the slide, or of the group that holds them. */
function moveSelected(move: OrderMove): void {
	const moved = new Set(selectedObjects().map(({ source }) => source));
	changeDrawingOrder((members) =>
		movedInOrder(members, (member) => moved.has(chosenShape(member)), move),
	);
}

function moving(move: OrderMove): Command {
	return { run: () => moveSelected(move), disabled: () => selectedObjects().length === 0 };
}

export const commands: Commands = {
	"arrange.bring-to-front": moving("front"),
	"arrange.bring-forward": moving("forward"),
	"arrange.send-to-back": moving("back"),
	"arrange.send-backward": moving("backward"),
};
