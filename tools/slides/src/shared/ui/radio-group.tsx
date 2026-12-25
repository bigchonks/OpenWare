import { createUniqueId, For, type JSX } from "solid-js";
import "./radio-group.css";

/** Radio buttons to choose one of `choices` with, under the group's name. `children` follow them. */
export function RadioGroup<Choice extends string | number>(props: {
	label: string;
	value: Choice;
	/** The choices with the names they show. */
	choices: readonly { readonly value: Choice; readonly label: string }[];
	disabled?: boolean;
	onChange: (value: Choice) => void;
	children?: JSX.Element;
}) {
	const group = createUniqueId();
	return (
		<fieldset class="radio-group" disabled={props.disabled}>
			<legend>{props.label}</legend>
			<For each={props.choices}>
				{({ value, label }) => (
					<label class="radio-group__choice">
						<input
							type="radio"
							name={group}
							checked={props.value === value}
							onChange={() => props.onChange(value)}
						/>
						{label}
					</label>
				)}
			</For>
			{props.children}
		</fieldset>
	);
}
