import type { JSX } from "solid-js";
import "./dialog-buttons.css";

/** The row of buttons at the foot of a dialog. */
export function DialogButtons(props: { children: JSX.Element }) {
	return <div class="dialog-buttons">{props.children}</div>;
}
