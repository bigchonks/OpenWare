import { onCleanup, onMount } from "solid-js";
import type { MenuAction } from "../model/menu-action.ts";
import { pressedKeys } from "../shared/pressed-keys.ts";

/** The keys that a text field keeps for its own text. */
const FIELD_KEYS = [
	...["A", "C", "V", "X", "Y", "Z"].map((key) => `Ctrl+${key}`),
	...["Shift+Delete", "Insert", "Ctrl+Insert", "Shift+Insert"],
];

/** What shortcuts call the keys that type another sign with Shift, or that type the same one as another key. */
const SIGN_KEYS: Readonly<Record<string, string>> = { Equal: "=", NumpadAdd: "Plus" };

/** The keys with a digit or a sign named by its key, as what it types with Shift differs between keyboards. Not with AltGr, which types signs of its own; Firefox takes Option on macOS for it. */
function namedKeys(event: KeyboardEvent): string | undefined {
	const [, digit] = /^Digit(\d)$/.exec(event.code) ?? [];
	const name = digit ?? SIGN_KEYS[event.code];
	const typesSign = event.getModifierState("AltGraph") && !event.metaKey;
	return name === undefined || typesSign ? undefined : pressedKeys(event, name);
}

/** The action whose shortcut a key press is: by what it types, or else by the digit or the sign on its key. */
function pressedAction(
	actions: readonly MenuAction[],
	event: KeyboardEvent,
): MenuAction | undefined {
	const actionOf = (keys: string) => actions.find((each) => each.shortcuts?.includes(keys));
	const named = namedKeys(event);
	return actionOf(pressedKeys(event)) ?? (named === undefined ? undefined : actionOf(named));
}

/** Whether a key press is for the text field it is made in. */
function isForField(event: KeyboardEvent): boolean {
	const { target } = event;
	const isField = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
	return isField && FIELD_KEYS.includes(pressedKeys(event));
}

/** A dialog that waits for its answer, unlike one that stays open beside the document. */
const ASKING_DIALOG = "dialog[open]:not([aria-modal='false'])";

/** Runs the action whose shortcut is pressed anywhere in the tool, except while a dialog waits for its answer. */
export function Shortcuts(props: { actions: readonly MenuAction[] }) {
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.defaultPrevented || document.querySelector(ASKING_DIALOG) !== null) return;
		if (isForField(event)) return;
		const action = pressedAction(props.actions, event);
		if (action === undefined) return;
		event.preventDefault();
		if (!action.disabled) action.run?.();
	};
	onMount(() => document.addEventListener("keydown", onKeyDown));
	onCleanup(() => document.removeEventListener("keydown", onKeyDown));
	return null;
}
