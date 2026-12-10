import { createSignal } from "solid-js";
import type { Command } from "./command.ts";

/** The open menu (position and commands); undefined while none. */
export const [openedMenu, setOpenedMenu] = createSignal<{
	x: number;
	y: number;
	commands: Command[];
}>();
/** Opens `commands` where `event` happened, replacing the browser's menu. */
export function openContextMenu(event: MouseEvent, commands: Command[]): void {
	event.preventDefault();
	setOpenedMenu({ x: event.clientX, y: event.clientY, commands });
}
