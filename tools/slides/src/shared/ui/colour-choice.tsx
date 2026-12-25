import type { JSX } from "solid-js";
import "./colour-choice.css";

/** A dialog's button that opens the colours, given as `menu`, with the colour in use now beside it. */
export function ColourChoice(props: { menu: JSX.Element; hex: string | undefined }) {
	return (
		<div class="colour-choice">
			{props.menu}
			<span class="colour-choice__swatch" style={{ "background-color": props.hex }} />
		</div>
	);
}
