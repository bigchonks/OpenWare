import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { onCleanup } from "solid-js";

/** The keys of a key press as the spec writes a shortcut, such as Ctrl+A or Ctrl+Shift+Z, with
 * Command on macOS as Control. */
function pressed(event: KeyboardEvent): string {
	const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
	const held = [event.ctrlKey || event.metaKey, event.altKey, event.shiftKey];
	return [...["Ctrl", "Alt", "Shift"].filter((_, index) => held[index]), key].join("+");
}

/** Whether a key goes to a field the user types in, where it keeps its usual meaning. */
function typing(target: EventTarget | null): boolean {
	return target instanceof Element && target.matches("input, textarea, select");
}

/** Runs each command in `keys` when its shortcut is pressed anywhere in the tool, except while
 * the user types in a field or a control has handled the key itself. */
export function Shortcuts(props: {
	session: HeadlessSession<PdfState>;
	keys: Readonly<Record<string, string>>;
}) {
	const onKey = (event: KeyboardEvent) => {
		const command = props.keys[pressed(event)];
		if (command === undefined || event.defaultPrevented || typing(event.target)) return;
		event.preventDefault();
		void props.session.run(command);
	};
	document.addEventListener("keydown", onKey);
	onCleanup(() => document.removeEventListener("keydown", onKey));
	return null;
}
