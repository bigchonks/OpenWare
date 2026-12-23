/** The keys of a key press as the spec writes a shortcut, such as Ctrl+Alt+Shift+F2, with Command on macOS as Ctrl. `typed` names the last key another way than by what it types. */
export function pressedKeys(event: KeyboardEvent, typed = event.key): string {
	const letter = typed === " " ? "Space" : typed;
	const key = letter.length === 1 ? letter.toUpperCase() : letter;
	const held = { Ctrl: event.ctrlKey || event.metaKey, Alt: event.altKey, Shift: event.shiftKey };
	const names = Object.entries(held).flatMap(([name, isHeld]) => (isHeld ? [name] : []));
	return [...names, key].join("+");
}
