import { createSignal, createUniqueId, onCleanup, onMount } from "solid-js";
import { focusDocument } from "../shared/focus-document.ts";
import { type MenuAction, MenuList } from "../shared/ui/menu-list.tsx";
import "./menu-button.css";

/** A menu of the menu bar: a button that opens a list of actions (the WAI-ARIA menu button). */
export function MenuButton(props: { label: string; actions: readonly MenuAction[] }) {
	const [open, setOpen] = createSignal(false);
	const id = createUniqueId();
	let root: HTMLDivElement | undefined;
	let trigger: HTMLButtonElement | undefined;

	const close = () => {
		setOpen(false);
		trigger?.focus();
	};
	const choose = (action: MenuAction) => {
		setOpen(false);
		focusDocument();
		action.run?.();
	};
	const onOutside = (event: PointerEvent) => {
		if (!root?.contains(event.target as Node)) setOpen(false);
	};
	onMount(() => document.addEventListener("pointerdown", onOutside));
	onCleanup(() => document.removeEventListener("pointerdown", onOutside));

	return (
		<div
			ref={root}
			class="menu"
			role="none"
			onKeyDown={(event) => event.key === "Tab" && setOpen(false)}
		>
			<button
				ref={trigger}
				type="button"
				class="quiet menu-button"
				aria-haspopup="menu"
				aria-expanded={open()}
				aria-controls={id}
				onClick={() => (open() ? close() : setOpen(true))}
			>
				{props.label}
			</button>
			<MenuList
				id={id}
				label={props.label}
				actions={props.actions}
				open={open()}
				onChoose={choose}
				onClose={close}
			/>
		</div>
	);
}
