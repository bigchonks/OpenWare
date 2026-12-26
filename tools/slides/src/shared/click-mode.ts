interface HeldKeys {
	readonly shiftKey: boolean;
	readonly ctrlKey: boolean;
	readonly metaKey: boolean;
}

/** How a click on an object, or a drag in the slide editor, changes the selection: with Shift or Ctrl (Command on macOS) held it adds and removes. */
export function clickMode({ shiftKey, ctrlKey, metaKey }: HeldKeys): "single" | "toggle" {
	return shiftKey || ctrlKey || metaKey ? "toggle" : "single";
}
