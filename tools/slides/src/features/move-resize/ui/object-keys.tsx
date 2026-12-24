import { listen } from "../../../model/listen.ts";
import { movingObjects } from "../../../model/move-objects.ts";
import { editedText } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";

/** The direction an arrow key gives, by its name. */
const DIRECTIONS: Readonly<Record<string, string>> = {
	ArrowUp: "up",
	ArrowDown: "down",
	ArrowLeft: "left",
	ArrowRight: "right",
};

/** Moves the selected objects with the arrow keys in `region`, the slide editor, and resizes them with Shift held, by the fine step with Ctrl (Command on macOS). In text being edited the keys move the text cursor. */
export function ObjectKeys(props: { session: Session; region: HTMLElement | undefined }) {
	const press = (event: KeyboardEvent) => {
		const direction = DIRECTIONS[event.key];
		const isTaken = event.defaultPrevented || event.altKey || editedText() !== null;
		if (direction === undefined || isTaken || movingObjects().length === 0) return;
		event.preventDefault();
		const command = event.shiftKey ? "object.resize-key" : "object.nudge";
		runCommand(props.session, command, { direction, fine: event.ctrlKey || event.metaKey });
	};
	listen(() => props.region, "keydown", press);
	return null;
}
