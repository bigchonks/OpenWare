import { createEffect, createSignal, onCleanup } from "solid-js";

/** How far the pointer moves with a row pressed before it drags that, in CSS pixels. */
const DRAG_START = 4;

/** Rows, one below another, that are clicked and dragged to other places among each other. */
interface Rows<Item> {
	/** What the rows are drawn as, in their order. */
	elements(): readonly Element[];
	/** What the row at an index shows. */
	itemAt(index: number): Item | undefined;
	onClick(item: Item): void;
	/** Drops a row in a gap between them, the first one being above them all. */
	onDrop(item: Item, gap: number): void;
}

/** What is pressed at a height of the window, and the gap between the rows that it is dragged to, once it is. */
interface Pressed<Item> {
	readonly item: Item;
	readonly y: number;
	readonly gap?: number;
}

/** The gap between rows that a height is nearest to: 0 above the first one, up to their count below the last. */
function gapAt(
	rows: readonly { readonly top: number; readonly bottom: number }[],
	y: number,
): number {
	const below = rows.findIndex(({ top, bottom }) => y < (top + bottom) / 2);
	return below < 0 ? rows.length : below;
}

/** Whether the pointer has moved far enough from a press, now or before, to drag what it pressed. */
function isDragging({ y, gap }: Pressed<unknown>, now: number): boolean {
	return gap !== undefined || Math.abs(now - y) >= DRAG_START;
}

/** Runs `cancel` when Escape is pressed while something is dragged. */
function cancelOnEscape(isDragged: () => boolean, cancel: () => void): void {
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Escape") cancel();
	};
	createEffect(() => {
		if (!isDragged()) return;
		document.addEventListener("keydown", onKeyDown);
		onCleanup(() => document.removeEventListener("keydown", onKeyDown));
	});
}

/** Follows the pointer from a press on a row: that is a click, or once it moves drags the row to a gap. Escape ends a drag. */
export function dragInRows<Item>(rows: Rows<Item>) {
	const [pressed, setPressed] = createSignal<Pressed<Item> | null>(null);
	const gap = () => pressed()?.gap;
	const cancel = () => setPressed(null);
	cancelOnEscape(() => gap() !== undefined, cancel);
	const press = (event: PointerEvent & { currentTarget: HTMLElement }) => {
		const at = rows.elements().findIndex((row) => row.contains(event.target as Node));
		const item = rows.itemAt(at);
		if (event.button !== 0 || item === undefined) return;
		// From here on, as a fast pointer has left a small row by its first move.
		event.currentTarget.setPointerCapture(event.pointerId);
		setPressed({ item, y: event.clientY });
	};
	const move = (event: PointerEvent) => {
		const held = pressed();
		if (held === null || !isDragging(held, event.clientY)) return;
		const areas = rows.elements().map((row) => row.getBoundingClientRect());
		setPressed({ ...held, gap: gapAt(areas, event.clientY) });
	};
	const release = () => {
		const held = pressed();
		cancel();
		if (held === null) return;
		if (held.gap === undefined) rows.onClick(held.item);
		else rows.onDrop(held.item, held.gap);
	};
	return { gap, press, move, release, cancel };
}
