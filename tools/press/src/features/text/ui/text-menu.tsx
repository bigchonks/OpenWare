import { onCleanup, onMount } from "solid-js";
import type { MenuAction } from "../../../model/menu-action.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { MenuList } from "../../../shared/ui/menu-list.tsx";
import { t } from "../../../text.ts";
import "./text-menu.css";

/** A point of the window, in CSS pixels. */
interface Point {
	readonly x: number;
	readonly y: number;
}

/** The menu that right-clicking the text opens at the pointer. */
export function TextMenu(props: {
	at: Point | null;
	/** What it holds alone, unless there is nothing. */
	instead: readonly MenuAction[];
	/** What it holds before Cut for the place that was clicked. */
	first: readonly MenuAction[];
	/** What cuts, copies and pastes. */
	clipboard: readonly MenuAction[];
	/** What it holds after Paste for the place that was clicked. */
	more: readonly MenuAction[];
	onClose: () => void;
}) {
	let root: HTMLDivElement | undefined;
	const actions = () =>
		props.instead.length > 0 ? props.instead : [...props.first, ...props.clipboard, ...props.more];
	const close = () => {
		props.onClose();
		focusDocument();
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
			class="text-menu"
			role="none"
			style={{ left: `${props.at?.x ?? 0}px`, top: `${props.at?.y ?? 0}px` }}
			onKeyDown={(event) => event.key === "Tab" && props.onClose()}
		>
			<MenuList
				label={t("document.menu")}
				actions={actions()}
				open={props.at !== null}
				onChoose={choose}
				onClose={close}
			/>
		</div>
	);
}
