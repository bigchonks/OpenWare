import { For, onCleanup, onMount } from "solid-js";
import type { Command } from "../model/command.ts";
import { CommandItem } from "./command-item.tsx";

/** Moves the focus to the item after or before `item` in its menu, wrapping round at the ends. */
function step(item: HTMLElement, key: string): void {
	const list = item.parentElement;
	let next: Element | null | undefined;
	if (key === "ArrowDown") next = item.nextElementSibling ?? list?.firstElementChild;
	if (key === "ArrowUp") next = item.previousElementSibling ?? list?.lastElementChild;
	if (next instanceof HTMLElement) next.focus();
}

/**
 * A menu opened at a point by a right-click, such as below the tracks. It focuses its first item,
 * the arrow keys move between items, and choosing one, Escape or pressing outside closes it.
 */
export function ContextMenu(props: {
	at: { x: number; y: number };
	commands: Command[];
	onClose: () => void;
}) {
	let list!: HTMLDivElement;
	const closeOutside = (event: PointerEvent) => {
		if (!list.contains(event.target as Node)) props.onClose();
	};
	onMount(() => {
		list.querySelector<HTMLElement>("[role='menuitem']:enabled")?.focus();
		document.addEventListener("pointerdown", closeOutside);
	});
	onCleanup(() => document.removeEventListener("pointerdown", closeOutside));
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Escape") props.onClose();
		else step(event.target as HTMLElement, event.key);
	};
	return (
		<div
			ref={list}
			class="menu__list frame__context-menu"
			role="menu"
			style={{ left: `${props.at.x}px`, top: `${props.at.y}px` }}
			onClick={() => props.onClose()}
			onKeyDown={onKeyDown}
		>
			<For each={props.commands}>{(command) => <CommandItem command={command} />}</For>
		</div>
	);
}
