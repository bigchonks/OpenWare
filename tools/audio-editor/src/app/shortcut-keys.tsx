import { onCleanup, onMount } from "solid-js";
import { type Command, runCommand } from "../model/command.ts";
import { givenKeys, keysOf } from "../model/shortcuts.ts";
import { spellKeys } from "../shared/spell-keys.ts";

/** Widgets that move among their parts, or change their value, with the arrow keys. */
const ARROW_WIDGETS = "[role^='menu'], [role='slider'], [role='listbox'], [role='radiogroup']";

/**
 * True when the key belongs to the focused control: any key in a text field, the arrows in a menu
 * or another widget they move in, and Space on a button.
 */
function ownedByControl(event: KeyboardEvent): boolean {
	const target = event.target;
	if (!(target instanceof HTMLElement)) return false;
	if (target.isContentEditable || target.matches("input, textarea, select")) return true;
	if (event.key.startsWith("Arrow") && target.closest(ARROW_WIDGETS)) return true;
	return event.key === " " && target.matches("button, [role^='menuitem']");
}

/** The command given `keys` in Preferences that has no item among the frame's shortcuts, run by its id. */
function givenCommand(keys: string): Command | undefined {
	const given = Object.keys(givenKeys).find((id) =>
		givenKeys[id]?.some((k) => spellKeys(k) === keys),
	);
	return given === undefined ? undefined : { id: given, name: given, run: () => undefined };
}

/** Runs the command whose shortcut, as Preferences may have changed it, is pressed outside text fields; other keys go to `onOtherKey`. */
export function ShortcutKeys(props: {
	commands: Command[];
	onOtherKey?: (event: KeyboardEvent) => void;
}) {
	const onKeyDown = (event: KeyboardEvent) => {
		if (ownedByControl(event)) return;
		const keys = spellKeys(event);
		const matching = props.commands.filter((each) =>
			keysOf(each).some((k) => spellKeys(k) === keys),
		);
		// The first that applies now, as Left seeks while playing and else moves the cursor.
		const command =
			matching.find((each) => each.enabled?.() !== false) ?? matching[0] ?? givenCommand(keys);
		if (command === undefined) {
			props.onOtherKey?.(event);
			return;
		}
		event.preventDefault();
		runCommand(command);
	};
	onMount(() => document.addEventListener("keydown", onKeyDown));
	onCleanup(() => document.removeEventListener("keydown", onKeyDown));
	return null;
}
