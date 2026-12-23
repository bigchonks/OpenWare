import { ChevronDown } from "lucide-solid";
import { createSignal, createUniqueId, onCleanup, onMount, Show } from "solid-js";
import type { MenuAction } from "../../model/menu-action.ts";
import { focusDocument } from "../focus-document.ts";
import { MenuList } from "./menu-list.tsx";
import "./menu-button.css";

/**
 * A button that opens a list of actions (the WAI-ARIA menu button): a menu of the menu bar, or with
 * `isArrow` the arrow beside a toolbar's button, which shows no name.
 */
export function MenuButton(props: {
	label: string;
	actions: readonly MenuAction[];
	isArrow?: boolean;
	disabled?: boolean | undefined;
}) {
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
				classList={{ "menu-button--arrow": props.isArrow }}
				aria-label={props.isArrow ? props.label : undefined}
				title={props.isArrow ? props.label : undefined}
				disabled={props.disabled}
				aria-haspopup="menu"
				aria-expanded={open()}
				aria-controls={id}
				onClick={() => (open() ? close() : setOpen(true))}
			>
				<Show when={props.isArrow} fallback={props.label}>
					<ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
				</Show>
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
