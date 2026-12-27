import type { JSX } from "solid-js";
import "./dialog-part.css";

/** The fields of a dialog that go together, beside each other under a heading. */
export function DialogPart(props: { heading: string; children: JSX.Element }) {
	return (
		<fieldset class="dialog-part">
			<legend>{props.heading}</legend>
			{props.children}
		</fieldset>
	);
}
