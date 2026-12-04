import { createEffect, on, onCleanup, Show } from "solid-js";
import { router } from "../router.ts";
import { isShortcut, quickSearch, shortcutLabel } from "../services/quick-search.ts";
import { AppSearch } from "./app-search.tsx";
import { SearchIcon } from "./icons.tsx";

const SHORTCUT = shortcutLabel(navigator.platform);

/** Opens quick search. `compact` shows only the icon; the name stays as the tooltip. */
export function QuickSearchButton(props: { compact?: boolean; class?: string }) {
	const compact = () => props.compact === true;
	return (
		<button
			type="button"
			class={["button", compact() ? "button--quiet" : "search-button", props.class]
				.filter(Boolean)
				.join(" ")}
			aria-haspopup="dialog"
			aria-keyshortcuts="Control+K Meta+K"
			title={`Search (${SHORTCUT})`}
			onClick={quickSearch.show}
		>
			<SearchIcon />
			<span class={compact() ? "visually-hidden" : "search-button__label"}>Search</span>
			<Show when={!compact()}>
				<span class="search-button__keys" aria-hidden="true">
					<kbd>{SHORTCUT}</kbd>
				</span>
			</Show>
		</button>
	);
}

/**
 * Quick search: a dialog over any page that finds apps and pages. Ctrl+K opens it, or Command+K on
 * a Mac. The browser returns focus to the control that opened it.
 */
export function QuickSearch() {
	let dialog: HTMLDialogElement | undefined;
	let pressedBackdrop = false;

	const onKeyDown = (event: KeyboardEvent) => {
		if (!isShortcut(event)) return;
		event.preventDefault();
		if (quickSearch.open()) quickSearch.hide();
		else quickSearch.show();
	};
	document.addEventListener("keydown", onKeyDown);
	onCleanup(() => document.removeEventListener("keydown", onKeyDown));

	createEffect(() => {
		if (quickSearch.open() && dialog?.open === false) {
			dialog.showModal();
			dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
		} else if (!quickSearch.open() && dialog?.open === true) dialog.close();
	});
	createEffect(on(router.path, quickSearch.hide, { defer: true }));

	return (
		<dialog
			ref={dialog}
			class="quick-search"
			aria-label="Search Openware"
			onClose={quickSearch.hide}
			onPointerDown={(event) => {
				pressedBackdrop = event.target === dialog;
			}}
			onPointerUp={(event) => {
				if (pressedBackdrop && event.target === dialog) quickSearch.hide();
			}}
		>
			<Show when={quickSearch.open()}>
				<div class="quick-search__panel">
					<AppSearch
						id="quick-search"
						label="Search Openware"
						placeholder="Search apps, or name software you know"
						launcher
						onOpen={quickSearch.hide}
					/>
					<p class="quick-search__hint" aria-hidden="true">
						<span>
							<kbd>↑</kbd>
							<kbd>↓</kbd> to move
						</span>
						<span>
							<kbd>Enter</kbd> to open
						</span>
						<span>
							<kbd>Esc</kbd> to close
						</span>
					</p>
				</div>
			</Show>
		</dialog>
	);
}
