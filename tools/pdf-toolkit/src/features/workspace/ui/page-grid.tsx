import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { createSignal, For, onCleanup, onMount } from "solid-js";
import { pages } from "../../../model/document.ts";
import { clearSelection, isSelected } from "../../../model/selection.ts";
import { nextFocus } from "../logic/next-focus.ts";
import { PageTile } from "./page-tile.tsx";
import "./page-grid.css";

type Session = HeadlessSession<PdfState>;

/** A click selects one page, Shift and a click a range, Control or Command and a click one more. */
function modeOf(event: MouseEvent): string {
	if (event.shiftKey) return "range";
	return event.ctrlKey || event.metaKey ? "toggle" : "single";
}

/** Handles a key in the list: the arrow keys, Home and End move the focus, Escape clears the
 * selection. Returns whether it used the key. */
function listKey(
	event: KeyboardEvent,
	keys: readonly string[],
	current: string,
	focus: (key: string) => void,
): boolean {
	const target = event.altKey ? undefined : nextFocus(keys, current, event.key);
	if (target !== undefined) focus(target);
	else if (event.key === "Escape") clearSelection();
	else return false;
	return true;
}

/** Control or Command and A selects every page, wherever the focus is outside a text field. */
function selectAllShortcut(session: Session): void {
	const onKey = (event: KeyboardEvent) => {
		const typing = event.target instanceof HTMLInputElement;
		if (typing || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "a") return;
		event.preventDefault();
		void session.run("pages.select-all");
	};
	onMount(() => document.addEventListener("keydown", onKey));
	onCleanup(() => document.removeEventListener("keydown", onKey));
}

/** The document's pages as a grid of tiles in a listbox that selects several pages. */
export function PageGrid(props: { session: Session }) {
	const [focused, setFocused] = createSignal("");
	const keys = () => pages().map((page) => page.key);
	const current = () => (keys().includes(focused()) ? focused() : (keys()[0] ?? ""));
	const select = (key: string, mode: string) =>
		void props.session.run("pages.select", { position: keys().indexOf(key) + 1, mode });
	let grid: HTMLDivElement | undefined;
	const focusPage = (key: string) => {
		setFocused(key);
		grid?.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (listKey(event, keys(), current(), focusPage)) event.preventDefault();
	};
	selectAllShortcut(props.session);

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
							select(page.key, modeOf(event));
						}}
						onToggle={() => select(page.key, "toggle")}
						onFocus={() => setFocused(page.key)}
					/>
				)}
			</For>
		</div>
	);
}
