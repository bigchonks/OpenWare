import { onCleanup, onMount } from "solid-js";
import type { MenuAction } from "../../model/menu-action.ts";
import { MenuList } from "./menu-list.tsx";
import "./pointer-menu.css";

/** A menu that opens at a point of the window, such as that of a right-click. */
export function PointerMenu(props: {
	label: string;
	/** Where it is open, in CSS pixels of the window, or null while it is closed. */
	at: { readonly x: number; readonly y: number } | null;
	actions: readonly MenuAction[];
	onClose: () => void;
	/** Takes the focus back as it closes by a key or a choice. */
	onLeave: () => void;
}) {
	let root: HTMLDivElement | undefined;
	const close = () => {
		props.onClose();
		props.onLeave();
	};
	const choose = (action: MenuAction) => {
		close();
		action.run?.();
	};
	const onOutside = (event: PointerEvent) => {
		if (!root?.contains(event.target as Node)) props.onClose();
	};
	onMount(() => document.addEventListener("pointerdown", onOutside));
	onCleanup(() => document.removeEventListener("pointerdown", onOutside));
	return (
		<div
			ref={root}
			class="pointer-menu"
			role="none"
			style={{ left: `${props.at?.x ?? 0}px`, top: `${props.at?.y ?? 0}px` }}
			onKeyDown={(event) => event.key === "Tab" && props.onClose()}
		>
			<MenuList
				label={props.label}
				actions={props.actions}
				open={props.at !== null}
				onChoose={choose}
				onClose={close}
			/>
		</div>
	);
}
