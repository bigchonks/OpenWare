import type { LucideProps } from "lucide-solid";
import {
	type Component,
	createSignal,
	createUniqueId,
	For,
	onCleanup,
	onMount,
	Show,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import type { Command, Submenu } from "../model/command.ts";
import { translate } from "../text.ts";
import { CommandItem } from "./command-item.tsx";
import { SubmenuItem } from "./submenu-item.tsx";

const ITEMS = ":scope > [role^='menuitem'], :scope > .menu > [role='menuitem']";

/** Moves the focus among the items of the menu that holds it, with the arrow keys, Home and End. */
function moveFocus(from: HTMLElement, key: string): void {
	const list = from.closest("[role='menu']");
	if (list === null) return;
	const items = Array.from(list.querySelectorAll<HTMLElement>(ITEMS));
	const at = items.indexOf(from);
	const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[key];
	if (next !== undefined) items.at(next % items.length)?.focus();
}

/** True for a click on a menu item that acts, rather than opening a submenu. */
function choseItem(event: MouseEvent): boolean {
	const item = (event.target as Element).closest("[role^='menuitem']");
	return item !== null && !item.hasAttribute("aria-haspopup");
}

/** A menu bar menu following Openware menu pattern: its commands with their shortcuts, and submenus. With `icon` its button is a small icon button, named and tipped by the menu's name, as a menu that repeats for each track is. */
export function MenuBarMenu(props: {
	name: string;
	commands: (Command | Submenu)[];
	icon?: Component<LucideProps>;
}) {
	const [open, setOpen] = createSignal(false);
	const [pointed, setPointed] = createSignal(false);
	const tip = createUniqueId();
	let root: HTMLDivElement | undefined;
	let button: HTMLButtonElement | undefined;
	const closeOutside = (event: MouseEvent) => {
		if (root !== undefined && !root.contains(event.target as Node)) setOpen(false);
	};
	onMount(() => {
		const listening = new AbortController();
		const { signal } = listening;
		document.addEventListener("click", closeOutside, { signal });
		// The menu bar of a phone closes over the open menu, which is closed when it opens again.
		root?.closest(".menu-bar")?.addEventListener("toggle", () => setOpen(false), { signal });
		onCleanup(() => listening.abort());
	});
	const onChoose = (event: MouseEvent) => {
		if (!choseItem(event)) return;
		const menuBar = root?.closest<HTMLElement>(".menu-bar");
		setOpen(false);
		// On a phone the menu bar lies over the tool. Its item is gone before the SDK can see that it ran.
		menuBar?.hidePopover?.();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Escape") return moveFocus(event.target as HTMLElement, event.key);
		setOpen(false);
		button?.focus();
	};
	return (
		<div
			class="menu"
			classList={{ "icon-button": !!props.icon, "icon-button--small": !!props.icon }}
			ref={root}
			onPointerEnter={() => setPointed(true)}
			onPointerLeave={() => setPointed(false)}
		>
			<button
				ref={button}
				type="button"
				class={props.icon ? "icon-button__control" : "quiet"}
				aria-label={props.icon && translate(props.name)}
				aria-describedby={props.icon && tip}
				aria-haspopup="menu"
				aria-expanded={open()}
				onClick={() => setOpen(!open())}
				onKeyDown={onKeyDown}
				onFocus={() => setPointed(true)}
				onBlur={() => setPointed(false)}
			>
				<Show when={props.icon} fallback={translate(props.name)}>
					<Dynamic component={props.icon} size={16} strokeWidth={1.5} aria-hidden="true" />
				</Show>
			</button>
			<Show when={props.icon}>
				<span id={tip} role="tooltip" class="icon-button__tooltip" hidden={!pointed() || open()}>
					{translate(props.name)}
				</span>
			</Show>
			<Show when={open()}>
				<div
					class="menu__list"
					role="menu"
					aria-label={translate(props.name)}
					ref={(list) => queueMicrotask(() => list.querySelector<HTMLElement>(ITEMS)?.focus())}
					onClick={onChoose}
					onKeyDown={onKeyDown}
				>
					<For each={props.commands}>
						{(entry) =>
							"items" in entry ? <SubmenuItem menu={entry} /> : <CommandItem command={entry} />
						}
					</For>
				</div>
			</Show>
		</div>
	);
}
