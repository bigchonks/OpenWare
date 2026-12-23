import { createSignal, createUniqueId, type JSX } from "solid-js";

/** Shows a tooltip under a toolbar's button while the pointer rests on it or it has the focus, until Escape. */
export function Tooltip(props: {
	text: string;
	/** Whether something else, such as the button's open menu, takes the tooltip's place. */
	isCovered?: boolean;
	/** Makes the button, which names the tooltip's id in aria-describedby. */
	children: (tip: string) => JSX.Element;
}) {
	const [shown, setShown] = createSignal(false);
	const tip = createUniqueId();
	return (
		<span
			class="icon-button"
			role="none"
			onPointerEnter={() => setShown(true)}
			onPointerLeave={() => setShown(false)}
			onFocusIn={() => setShown(true)}
			onFocusOut={() => setShown(false)}
			onKeyDown={(event) => event.key === "Escape" && setShown(false)}
		>
			{props.children(tip)}
			<span
				id={tip}
				role="tooltip"
				class="icon-button__tooltip"
				hidden={!shown() || props.isCovered}
			>
				{props.text}
			</span>
		</span>
	);
}
