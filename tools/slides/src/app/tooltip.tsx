import { createEffect, createSignal, createUniqueId, type JSX } from "solid-js";

/** The room left free between a tooltip and the sides of the window, in pixels. */
const MARGIN = 4;

/** Centres a tooltip under its button, or as near to that as the sides of the window allow. */
function keepInWindow(tip: HTMLElement): void {
	tip.style.translate = "-50% 0";
	const { left, right } = tip.getBoundingClientRect();
	const most = document.documentElement.clientWidth - MARGIN;
	const shift = Math.max(MARGIN - left, Math.min(0, most - right));
	tip.style.translate = `calc(-50% + ${shift}px) 0`;
}

/** An icon button with its tooltip, which shows while the pointer is on it or it has the focus. `children` makes the button, which names the tooltip's id in aria-describedby. */
export function Tooltip(props: { text: string; children: (id: string) => JSX.Element }) {
	const [shown, setShown] = createSignal(false);
	const id = createUniqueId();
	let tip: HTMLSpanElement | undefined;
	// Anew when its text changes too, as Undo's does with each change.
	createEffect(() => {
		if (shown() && props.text !== "" && tip !== undefined) keepInWindow(tip);
	});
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
			<span ref={tip} id={id} role="tooltip" class="icon-button__tooltip" hidden={!shown()}>
				{props.text}
			</span>
		</span>
	);
}
