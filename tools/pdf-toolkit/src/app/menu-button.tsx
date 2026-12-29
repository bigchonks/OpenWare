import { createSignal, createUniqueId, For, onCleanup } from "solid-js";
import "./menu-button.css";

/** One item of a toolbar menu. */
export interface MenuEntry {
	label: string;
	onSelect: () => void;
	disabled?: boolean;
}

function items(list: HTMLElement): HTMLElement[] {
	return Array.from(list.querySelectorAll<HTMLElement>('[role="menuitem"]:enabled'));
}

function step(list: HTMLElement, key: string): void {
	const all = items(list);
	const at = all.indexOf(document.activeElement as HTMLElement);
	const targets: Record<string, number> = {
		ArrowDown: (at + 1) % all.length,
		ArrowUp: (at - 1 + all.length) % all.length,
		Home: 0,
		End: all.length - 1,
	};
	all[targets[key] ?? at]?.focus();
}

function isOutside(trigger: HTMLElement | undefined, event: Event): boolean {
	const root = trigger?.parentElement;
	return root != null && !root.contains(event.target as Node);
}

/** Whether the press is in the menu bar while it covers a phone. Closing a menu there at once would
 * move the button under the finger before its click. */
function inOpenBar(event: Event): boolean {
	const { target } = event;
	return target instanceof Element && target.closest(".menu-bar:popover-open") !== null;
}

/** Calls `close` on a press outside the menu of `trigger`, or in an open menu bar on the click. */
function closeOutside(trigger: () => HTMLElement | undefined, close: () => void): void {
	const onClick = (event: Event) => {
		if (isOutside(trigger(), event)) close();
	};
	const onPress = (event: Event) => {
		if (!inOpenBar(event)) onClick(event);
	};
	document.addEventListener("pointerdown", onPress);
	document.addEventListener("click", onClick);
	onCleanup(() => {
		document.removeEventListener("pointerdown", onPress);
		document.removeEventListener("click", onClick);
	});
}

/** Focuses the first item of a menu's list, once the list is rendered. */
function focusFirst(list: HTMLElement | undefined): void {
	if (list !== undefined) items(list)[0]?.focus();
}

/** Moves between a menu's items on the arrow keys, Home and End, and closes it on Escape. */
function onMenuKey(event: KeyboardEvent, close: (refocus: boolean) => void): void {
	if (event.key === "Escape") close(true);
	else step(event.currentTarget as HTMLElement, event.key);
}

/** A toolbar menu: a button that opens a list of menu items (the WAI-ARIA menu button). */
export function MenuButton(props: { label: string; entries: MenuEntry[] }) {
	const [open, setOpen] = createSignal(false);
	let trigger: HTMLButtonElement | undefined;
	let list: HTMLDivElement | undefined;
	const id = createUniqueId();

	const show = () => {
		setOpen(true);
		focusFirst(list);
	};
	const close = (refocus: boolean) => {
		setOpen(false);
		if (refocus) trigger?.focus();
	};
	closeOutside(
		() => trigger,
		() => open() && close(false),
	);

	return (
		<div class="menu">
			<button
				ref={trigger}
				type="button"
				class="quiet"
				aria-haspopup="menu"
				aria-expanded={open()}
				aria-controls={id}
				onClick={() => (open() ? close(false) : show())}
			>
				{props.label}
			</button>
			<div
				ref={list}
				class="menu__list"
				role="menu"
				id={id}
				hidden={!open()}
				onKeyDown={(event) => onMenuKey(event, close)}
			>
				<For each={props.entries}>
					{(entry) => (
						<button
							type="button"
							role="menuitem"
							tabIndex={-1}
							disabled={entry.disabled}
							onClick={() => {
								close(true);
								entry.onSelect();
							}}
						>
							{entry.label}
						</button>
					)}
				</For>
			</div>
		</div>
	);
}
