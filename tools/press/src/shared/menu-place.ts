/** A point of the window, in CSS pixels. */
export interface Point {
	readonly x: number;
	readonly y: number;
}

/** What a right-click or the menu key on a list opens a menu for: the number of an option and the point it opens at. */
export function menuPlace(
	event: MouseEvent,
	options: readonly Element[],
	active: number,
): { readonly index: number; readonly at: Point } | undefined {
	const pressed = options.findIndex((option) => option.contains(event.target as Node));
	if (pressed >= 0) return { index: pressed, at: { x: event.clientX, y: event.clientY } };
	// The menu key asks for it on the list, which keeps the focus, and gets it under the active option.
	const box = options[active]?.getBoundingClientRect();
	return box && { index: active, at: { x: box.left, y: box.bottom } };
}
