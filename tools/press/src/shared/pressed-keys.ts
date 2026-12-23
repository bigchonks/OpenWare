/** The keys of a key press as the spec writes a shortcut, such as Ctrl+Alt+Shift+F2, with Command on macOS as Ctrl. */
export function pressedKeys(event: KeyboardEvent): string {
	const letter = event.key === " " ? "Space" : event.key;
	const key = letter.length === 1 ? letter.toUpperCase() : letter;
	const held = { Ctrl: event.ctrlKey || event.metaKey, Alt: event.altKey, Shift: event.shiftKey };
	const names = Object.entries(held).flatMap(([name, isHeld]) => (isHeld ? [name] : []));
	return [...names, key].join("+");
}
