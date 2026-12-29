import { createSignal, For, Show } from "solid-js";
import type { Submenu } from "../model/command.ts";
import { translate } from "../text.ts";
import { CommandItem } from "./command-item.tsx";

/** Keeps an open submenu in the window: before its item when there is no room after it, and moved up when it would run off the bottom. */
function keepInWindow(list: HTMLElement): void {
	const box = list.getBoundingClientRect();
	const { clientWidth, clientHeight } = document.documentElement;
	if (box.right > clientWidth) list.classList.add("menu__list--before");
	const below = box.bottom - clientHeight;
	if (below > 0) list.style.translate = `0 ${-Math.min(below, box.top)}px`;
}

/** A menu item that opens its submenu on Right Arrow, Enter, a click or hovering; Left Arrow, Escape or a tap on the open item closes it. */
export function SubmenuItem(props: { menu: Submenu }) {
	const [open, setOpen] = createSignal(false);
	const [hovered, setHovered] = createSignal(false);
	const hover = (inside: boolean) => {
		setHovered(inside);
		setOpen(inside);
	};
	let trigger: HTMLButtonElement | undefined;
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.target === trigger && (event.key === "ArrowRight" || event.key === "Enter")) {
			event.preventDefault();
			setOpen(true);
			trigger?.nextElementSibling?.querySelector<HTMLElement>("[role^='menuitem']")?.focus();
		} else if ((event.key === "ArrowLeft" || event.key === "Escape") && open()) {
			// Closes only this submenu, leaving the menu that holds it open.
			event.stopPropagation();
			setOpen(false);
			trigger?.focus();
		}
	};
	return (
		<div class="menu" role="none" onMouseLeave={() => hover(false)}>
			<button
				ref={trigger}
				type="button"
				role="menuitem"
				tabindex="-1"
				aria-haspopup="menu"
				aria-expanded={open()}
				onClick={() => setOpen(hovered() || !open())}
				onMouseEnter={() => hover(true)}
				onKeyDown={onKeyDown}
			>
				{translate(props.menu.name)}
			</button>
			<Show when={open()}>
				<div
					class="menu__list"
					role="menu"
					aria-label={translate(props.menu.name)}
					ref={(list) => queueMicrotask(() => keepInWindow(list))}
					onKeyDown={onKeyDown}
				>
					<For each={props.menu.items}>{(command) => <CommandItem command={command} />}</For>
				</div>
			</Show>
		</div>
	);
}
