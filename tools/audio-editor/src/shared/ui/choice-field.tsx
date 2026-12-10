import { For } from "solid-js";
import { translate } from "../../text.ts";

/** A combobox labelled `label` of `options`, each a value and its label in English, shown in the person's language, with `value` chosen. */
export function ChoiceField(props: {
	label: string;
	options: [string, string][];
	value: string;
	onChange: (value: string) => void;
}) {
	return (
		<label class="field">
			{props.label}
			<select onChange={(event) => props.onChange(event.currentTarget.value)}>
				<For each={props.options}>
					{([value, label]) => (
						<option value={value} selected={value === props.value}>
							{translate(label)}
						</option>
					)}
				</For>
			</select>
		</label>
	);
}
