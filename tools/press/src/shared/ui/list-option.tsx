import { createEffect, type JSX } from "solid-js";

/** An option of a listbox that keeps the focus itself. It scrolls into view as it becomes the active one, and a press chooses it. */
export function ListOption(props: {
	id: string;
	class: string;
	isActive: boolean;
	/** Whether it is the one in use, where that is not the active one. */
	isSelected?: boolean;
	style?: JSX.CSSProperties;
	onChoose: () => void;
	onPoint?: () => void;
	children: JSX.Element;
}) {
	let option: HTMLDivElement | undefined;
	createEffect(() => {
		if (props.isActive) option?.scrollIntoView({ block: "nearest" });
	});
	const onMouseDown = (event: MouseEvent) => {
		event.preventDefault();
		if (event.button === 0) props.onChoose();
	};
	return (
		<div
			ref={option}
			id={props.id}
			role="option"
			tabIndex={-1}
			class={props.class}
			aria-selected={props.isSelected ?? props.isActive}
			style={props.style}
			onPointerMove={() => props.onPoint?.()}
			onMouseDown={onMouseDown}
		>
			{props.children}
		</div>
	);
}
