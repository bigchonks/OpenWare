interface Point {
	readonly x: number;
	readonly y: number;
}

/** The place in the page's text nearest a point of the window. WebKit knows only the older way to ask. */
function textPlaceAt({ x, y }: Point): readonly [node: Node, offset: number] | undefined {
	const position = document.caretPositionFromPoint?.(x, y);
	if (position) return [position.offsetNode, position.offset];
	const range = document.caretRangeFromPoint?.(x, y);
	return range ? [range.startContainer, range.startOffset] : undefined;
}

/** Puts the browser's text cursor at a point of the window, where that is in the text being edited. */
export function placeCursor(point: Point): void {
	const [node, offset] = textPlaceAt(point) ?? [];
	const isInText = node?.parentElement?.closest("[contenteditable='true']");
	if (node !== undefined && isInText) document.getSelection()?.collapse(node, offset);
}
