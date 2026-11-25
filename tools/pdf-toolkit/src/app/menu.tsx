import { children, createSignal, createUniqueId, type JSX, onCleanup } from "solid-js";
import "./menu.css";

const ITEMS = '[role="menuitem"]:not(:disabled)';

interface Parts {
	wrapper?: HTMLDivElement;
	trigger?: HTMLButtonElement;
	list?: HTMLDivElement;
}

function entriesOf(list: HTMLElement | undefined): HTMLElement[] {
	return [...(list?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
}

/** Focuses the first or last item of the menu. */
function focusEnd(list: HTMLElement | undefined, last: boolean): void {
	const all = entriesOf(list);
	(last ? all.at(-1) : all[0])?.focus();
}

/** Moves the focus `step` items on, wrapping around. */
function moveFocus(list: HTMLElement | undefined, step: number): void {
	const all = entriesOf(list);
	const at = all.indexOf(document.activeElement as HTMLElement);
	all[(at + step + all.length) % all.length]?.focus();
}

/** Arrow Down opens the menu on its first item, Arrow Up on its last. */
function onTriggerKey(event: KeyboardEvent, show: (last: boolean) => void): void {
	if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
	event.preventDefault();
	show(event.key === "ArrowUp");
}

/** Runs the action of a key pressed in the open menu; Tab also closes it. */
function onListKey(event: KeyboardEvent, keys: Record<string, () => void>, close: () => void) {
	if (event.key === "Tab") close();
	const action = keys[event.key];
	if (action === undefined) return;
	event.preventDefault();
	action();
}

/** Opening, closing and moving the focus through one menu's items. */
function createMenuControl(parts: Parts) {
	const [open, setOpen] = createSignal(false);
	const close = (refocus: boolean) => {
		setOpen(false);
		if (refocus) parts.trigger?.focus();
	};
	const show = (last: boolean) => {
		setOpen(true);
		focusEnd(parts.list, last);
	};
	const listKeys: Record<string, () => void> = {
		ArrowDown: () => moveFocus(parts.list, 1),
		ArrowUp: () => moveFocus(parts.list, -1),
		Home: () => focusEnd(parts.list, false),
		End: () => focusEnd(parts.list, true),
		Escape: () => close(true),
	};
	const onOutside = (event: PointerEvent) => {
		if (open() && !parts.wrapper?.contains(event.target as Node)) close(false);
	};
	document.addEventListener("pointerdown", onOutside);
	onCleanup(() => document.removeEventListener("pointerdown", onOutside));
	return {
		open,
		toggle: () => (open() ? close(false) : show(false)),
		onTriggerKey: (event: KeyboardEvent) => onTriggerKey(event, show),
		onListKey: (event: KeyboardEvent) => onListKey(event, listKeys, () => close(false)),
		onListClick(event: MouseEvent) {
			if ((event.target as Element).closest(ITEMS) !== null) close(true);
		},
	};
}

/** A menu button. The menu opens below it, moves between its items with the arrow keys, and
 * closes on Escape, on a click outside it or once an item is chosen. */
export function Menu(props: { label: string; children?: JSX.Element }) {
	const items = children(() => props.children);
	const id = createUniqueId();
	const parts: Parts = {};
	const menu = createMenuControl(parts);
	return (
		<div class="menu" ref={parts.wrapper}>
			<button
				ref={parts.trigger}
				type="button"
				class="quiet"
				id={`${id}-button`}
				aria-haspopup="menu"
				aria-expanded={menu.open()}
				aria-controls={`${id}-menu`}
				disabled={items.toArray().length === 0}
				onClick={() => menu.toggle()}
				onKeyDown={(event) => menu.onTriggerKey(event)}
			>
				{props.label}
			</button>
			<div
				ref={parts.list}
				class="menu__list"
				role="menu"
				id={`${id}-menu`}
				aria-labelledby={`${id}-button`}
				hidden={!menu.open()}
				onKeyDown={(event) => menu.onListKey(event)}
				onClick={(event) => menu.onListClick(event)}
			>
				{items()}
			</div>
		</div>
	);
}
