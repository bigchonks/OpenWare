import { createSignal, createUniqueId, type JSX } from "solid-js";
import type { MenuAction } from "../../model/menu-action.ts";
import { MenuList } from "./menu-list.tsx";
import "./dialog-menu.css";

/** A button of a dialog that opens a menu, and gets the focus back from it. */
export function DialogMenu(props: {
	/** What the button reads after what stands in it. */
	label: string;
	/** What it tells of its value, if it has one. */
	value?: string | undefined;
	actions: readonly MenuAction[];
	disabled?: boolean | undefined;
	class?: string;
	children?: JSX.Element;
}) {
	const [open, setOpen] = createSignal(false);
	const [corner, setCorner] = createSignal({ left: 0, top: 0 });
	const id = createUniqueId();
	let trigger: HTMLButtonElement | undefined;
	const show = () => {
		const box = trigger?.getBoundingClientRect();
		if (box !== undefined) setCorner({ left: box.left, top: box.bottom });
		setOpen(!open());
	};
	const close = () => {
		setOpen(false);
		trigger?.focus();
	};
	const choose = (action: MenuAction) => {
		close();
		action.run?.();
	};
	const onFocusOut = ({ currentTarget, relatedTarget }: FocusEvent & { currentTarget: Node }) => {
		const isInside = relatedTarget instanceof Node && currentTarget.contains(relatedTarget);
		if (!isInside) setOpen(false);
	};
	return (
		<div
			class={`menu dialog-menu ${props.class ?? ""}`}
			role="none"
			style={{
				"--dialog-menu-left": `${corner().left}px`,
				"--dialog-menu-top": `${corner().top}px`,
			}}
			onFocusOut={onFocusOut}
		>
			<button
				ref={trigger}
				type="button"
				disabled={props.disabled}
				aria-haspopup="menu"
				aria-expanded={open()}
				aria-describedby={props.value === undefined ? undefined : id}
				title={props.value || undefined}
				onClick={show}
			>
				{props.children}
				{props.label}
			</button>
			<span id={id} hidden>
				{props.value}
			</span>
			<MenuList
				label={props.label}
				actions={props.actions}
				open={open()}
				onChoose={choose}
				onClose={close}
			/>
		</div>
	);
}
