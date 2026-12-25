import type { HeadlessSession } from "@openware/tool-sdk/headless";
import type { Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, selection } from "../../model/document.ts";
import { chosenObjects, isFloating, noneFloats } from "../../model/floating-selection.ts";
import type { PlacedObject } from "../../model/layout.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { orderObjects } from "../../model/order-objects.ts";
import type { OfficePackage } from "../../model/package.ts";
import { drawingLayout } from "../../model/shown-layout.ts";
import { wrapObjects } from "../../model/wrap-objects.ts";
import { t } from "../../text.ts";
import { type OrderMove, reordered } from "./logic/reordered.ts";

const FORWARD = "arrange.bring-forward";
const TO_FRONT = "arrange.bring-to-front";
const OVER_TEXT = "arrange.bring-in-front-of-text";
const BACKWARD = "arrange.send-backward";
const TO_BACK = "arrange.send-to-back";
const UNDER_TEXT = "arrange.send-behind-text";

function chosenFloating(): PlacedObject[] {
	return chosenObjects(drawingLayout()).filter(isFloating);
}

/** The document's package with the selected floating objects moved in the drawing order. */
function movedInOrder(move: OrderMove): OfficePackage {
	const document = currentDocument();
	// A view reads the document in one of its own, whose objects share only their elements.
	const elements = new Set(chosenFloating().map(({ anchored }) => anchored.element));
	const chosen = new Set(document.drawings.filter(({ element }) => elements.has(element)));
	return orderObjects(document, (side) => reordered(side, chosen, move));
}

/** The document's package with the selected floating objects on one side of the text. Those there already stay as they are. */
function movedPastText(wrapping: "behind" | "in-front"): OfficePackage {
	const isBehind = wrapping === "behind";
	const moving = chosenFloating().filter(
		({ drawing }) => (drawing.wrapping === "behind") !== isBehind,
	);
	const objects = moving.map(({ anchored, drawing }) => ({
		...{ anchored, drawing, wrapping, settings: drawing.wrap },
		offsets: { across: 0, down: 0 },
	}));
	return wrapObjects(currentDocument(), objects);
}

/** Changes how the selected objects are drawn among the others, as one step of Undo unless it changes nothing. */
function arrange(name: string, change: () => OfficePackage): void {
	const pack = change();
	if (pack === currentDocument().pack) return;
	applyEdit({
		name,
		pack,
		selection: selection(),
		repeat: () => {
			if (!noneFloats()) arrange(name, change);
		},
	});
}

function ordering(name: () => string, change: () => OfficePackage): Command {
	return { run: () => arrange(name(), change), disabled: noneFloats };
}

export const commands: Commands = {
	[FORWARD]: ordering(
		() => t("arrange.bring-forward"),
		() => movedInOrder("forward"),
	),
	[TO_FRONT]: ordering(
		() => t("arrange.bring-to-front"),
		() => movedInOrder("to-front"),
	),
	[OVER_TEXT]: ordering(
		() => t("arrange.bring-in-front-of-text"),
		() => movedPastText("in-front"),
	),
	[BACKWARD]: ordering(
		() => t("arrange.send-backward"),
		() => movedInOrder("backward"),
	),
	[TO_BACK]: ordering(
		() => t("arrange.send-to-back"),
		() => movedInOrder("to-back"),
	),
	[UNDER_TEXT]: ordering(
		() => t("arrange.send-behind-text"),
		() => movedPastText("behind"),
	),
};

/** The Bring Forward and Send Backward submenus of the Arrange menu, and the Order submenu that a right-click on an object offers. */
export function orderActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const disabled = state.disabled.includes(FORWARD);
	const forward = plain(FORWARD, t("arrange.bring-forward"));
	const toFront = plain(TO_FRONT, t("arrange.bring-to-front"));
	const overText = plain(OVER_TEXT, t("arrange.bring-in-front-of-text"));
	const backward = plain(BACKWARD, t("arrange.send-backward"));
	const toBack = plain(TO_BACK, t("arrange.send-to-back"));
	const underText = plain(UNDER_TEXT, t("arrange.send-behind-text"));
	const menu: MenuAction[] = [
		{ label: forward.label, disabled, submenu: [forward, toFront, overText] },
		{ label: backward.label, disabled, submenu: [backward, toBack, underText] },
	];
	const order: MenuAction = {
		label: t("arrange.order"),
		disabled,
		submenu: [toFront, toBack, forward, backward, overText, underText],
	};
	return { menu, context: () => (selection().kind === "objects" ? [order] : []) };
}
