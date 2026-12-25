import { createEffect } from "solid-js";
import "./check-field.css";

/** A checkbox with its label, neither checked nor clear while `checked` is null. */
export function CheckField(props: {
	label: string;
	checked: boolean | null;
	disabled?: boolean;
	onChange: (checked: boolean) => void;
}) {
	let input: HTMLInputElement | undefined;
	createEffect(() => {
		if (input !== undefined) input.indeterminate = props.checked === null;
	});
	return (
		<label class="check-field">
			<input
				ref={input}
				type="checkbox"
				checked={props.checked ?? false}
				disabled={props.disabled}
				onChange={(event) => props.onChange(event.currentTarget.checked)}
			/>
			{props.label}
		</label>
	);
}
