import { createSignal, For } from "solid-js";
import { pages } from "../../../model/document.ts";
import {
	clearSelection,
	isSelected,
	selectAll,
	selectOnly,
	selectRange,
	toggleSelected,
} from "../../../model/selection.ts";
import { nextFocus } from "../logic/next-focus.ts";
import { PageTile } from "./page-tile.tsx";
import "./page-grid.css";

/** A click selects one page, Shift and a click a range, Control or Command and a click one more. */
function pick(event: MouseEvent, keys: readonly string[], key: string): void {
	if (event.shiftKey) selectRange(keys, key);
	else if (event.ctrlKey || event.metaKey) toggleSelected(key);
	else selectOnly(key);
}

/** Handles a key in the list: the arrow keys, Home and End move the focus, Control or Command
 * and A selects every page, Escape clears the selection. Returns whether it used the key. */
function listKey(
	event: KeyboardEvent,
	keys: readonly string[],
	current: string,
	focus: (key: string) => void,
): boolean {
	const target = event.altKey ? undefined : nextFocus(keys, current, event.key);
	if (target !== undefined) focus(target);
	else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") selectAll(keys);
	else if (event.key === "Escape") clearSelection();
	else return false;
	return true;
}

/** The document's pages as a grid of tiles in a listbox that selects several pages. */
export function PageGrid() {
	const [focused, setFocused] = createSignal("");
	const keys = () => pages().map((page) => page.key);
	const current = () => (keys().includes(focused()) ? focused() : (keys()[0] ?? ""));
	let grid: HTMLDivElement | undefined;
	const focusPage = (key: string) => {
		setFocused(key);
		grid?.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (listKey(event, keys(), current(), focusPage)) event.preventDefault();
	};

	return (
		<div
			ref={grid}
			class="page-grid"
			role="listbox"
			aria-label="Pages"
			aria-multiselectable="true"
			onKeyDown={onKeyDown}
		>
			<For each={pages()}>
				{(page) => (
					<PageTile
						page={page}
						selected={isSelected(page.key)}
						focusable={current() === page.key}
						onPick={(event) => {
							setFocused(page.key);
							pick(event, keys(), page.key);
						}}
						onToggle={() => toggleSelected(page.key)}
						onFocus={() => setFocused(page.key)}
					/>
				)}
			</For>
		</div>
	);
}
