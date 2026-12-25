import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { batch } from "solid-js";
import { optionalFlag, requiredChoice } from "../../model/arguments.ts";
import { barPlaceIn, type ChangeArea, changeAreasIn } from "../../model/change-areas.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { type EditingMode, setMode } from "../../model/document.ts";
import type { PlacedLine } from "../../model/layout.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { isTrackingLocked } from "../../model/protection.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { authorArgument, GUEST, isTracking, setAuthor } from "../../model/tracking.ts";
import { isReading } from "../../model/view.ts";
import { t } from "../../text.ts";

const TRACK = "tracking.track-changes";
const MODE = "tracking.mode";

/** How a document can be worked on, in the order of the Mode box. */
export const MODES: readonly EditingMode[] = ["Editing", "Reviewing", "Viewing"];

/** Starts a session, whose changes are a guest's until a command names someone. */
export function startTracking(): void {
	setAuthor(GUEST);
}

function trackChanges(args: Arguments): void {
	const on = optionalFlag(args, "on") ?? !isTracking();
	const author = authorArgument(args);
	batch(() => {
		if (author !== undefined) setAuthor(author);
		setMode(on ? "Reviewing" : "Editing");
	});
}

export const commands: Commands = {
	[TRACK]: {
		run: trackChanges,
		disabled: () => isTrackingLocked() || isReading(),
		pressed: () => (isTracking() ? t("tracking.track-changes") : undefined),
	},
	[MODE]: {
		run(args) {
			setMode(requiredChoice(args, "mode", MODES));
		},
		disabled: isTrackingLocked,
	},
};

// What the interface shows

/** Whether the Mode box cannot be used now. */
export function isModeFixed(state: CommandState): boolean {
	return state.disabled.includes(MODE);
}

/** The status bar's toggle, whose keys work everywhere, and the Review menu's submenu. */
export function trackingActions(session: HeadlessSession, state: CommandState) {
	const { toggle } = commandActions(session, state);
	const button = toggle(TRACK, t("tracking.track-changes"), "Ctrl+Shift+E");
	const everyone: MenuAction = { ...button, label: t("tracking.for-everyone") };
	const menu: MenuAction = { label: t("tracking.menu"), submenu: [everyone] };
	return { button, menu };
}

/** The tracked changes that a line shows. */
export function changeAreas(placed: PlacedLine): ChangeArea[] {
	return changeAreasIn(shownLayout().document, placed);
}

/** Where the bar beside a changed line stands. */
export function barPlace(placed: PlacedLine): number {
	return barPlaceIn(shownLayout(), placed);
}
