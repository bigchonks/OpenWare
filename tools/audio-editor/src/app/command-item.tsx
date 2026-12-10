import { createUniqueId, Show } from "solid-js";
import { type Command, runCommand } from "../model/command.ts";
import { keysOf } from "../model/shortcuts.ts";
import { t, translate } from "../text.ts";

/**
 * A menu item running `command`, its shortcut shown beside its name and left out of its accessible
 * name. Like every menu item it is out of the tab order, as the arrow keys move between items. An
 * item that turns a switch on and off, or makes one choice of several, stays a menuitem, as the
 * spec names its control, and tells whether it is checked in its description and its mark.
 */
export function CommandItem(props: { command: Command }) {
	const keys = () => keysOf(props.command)[0];
	const state = createUniqueId();
	return (
		<button
			type="button"
			role="menuitem"
			data-checked={props.command.checked?.()}
			aria-describedby={props.command.checked && state}
			tabindex="-1"
			aria-keyshortcuts={keys()?.replace("Ctrl", "Control")}
			disabled={props.command.enabled?.() === false}
			onClick={() => runCommand(props.command)}
		>
			{translate(props.command.name)}
			<Show when={props.command.checked}>
				<span id={state} hidden>
					{props.command.checked?.() ? t("Checked") : t("Not checked")}
				</span>
			</Show>
			<Show when={keys()}>
				<span aria-hidden="true">
					<kbd>{keys()}</kbd>
				</span>
			</Show>
		</button>
	);
}
