import { For } from "solid-js";

/** A list to choose one of `choices` from, blank while `value` is empty. */
export function ChoiceField<Choice extends string>(props: {
	label: string;
	value: Choice | "";
	/** The choices with the names they show. */
	choices: readonly { readonly value: Choice; readonly label: string }[];
	disabled?: boolean;
	onChange: (value: Choice) => void;
}) {
	const choose = (value: string) => {
		const chosen = props.choices.find((choice) => choice.value === value);
		if (chosen !== undefined) props.onChange(chosen.value);
	};
	return (
		<label class="field">
			{props.label}
			<select disabled={props.disabled} onChange={(event) => choose(event.currentTarget.value)}>
				<option value="" hidden selected={props.value === ""} />
				<For each={props.choices}>
					{({ value, label }) => (
						<option value={value} selected={props.value === value}>
							{label}
						</option>
					)}
				</For>
			</select>
		</label>
	);
}
