import { createSignal, createUniqueId, type JSX } from "solid-js";

/** An icon button with its tooltip, which shows while the pointer is on it or it has the focus. `children` makes the button, which names the tooltip's id in aria-describedby. */
export function Tooltip(props: { text: string; children: (id: string) => JSX.Element }) {
	const [shown, setShown] = createSignal(false);
	const id = createUniqueId();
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
			{props.children(id)}
			<span id={id} role="tooltip" class="icon-button__tooltip" hidden={!shown()}>
				{props.text}
			</span>
		</span>
	);
}
