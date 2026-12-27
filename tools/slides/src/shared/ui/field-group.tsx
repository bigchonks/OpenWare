import type { JSX } from "solid-js";
import "./field-group.css";

/** Fields of a dialog that belong together, under their name. */
export function FieldGroup(props: { name: string; children: JSX.Element }) {
	return (
		<fieldset class="field-group">
			<legend>{props.name}</legend>
			{props.children}
		</fieldset>
	);
}
