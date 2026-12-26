import { For } from "solid-js";

/** A choice between leaving a setting as it is, "", and the values that it can have. */
export function OwnChoice(props: {
	label: string;
	/** What the choice reads that leaves the setting. */
	unset: string;
	value: string;
	choices: readonly { readonly value: string; readonly label: string }[];
	onChoose: (value: string) => void;
}) {
	return (
		<label class="field">
			{props.label}
			<select value={props.value} onChange={(event) => props.onChoose(event.currentTarget.value)}>
				<option value="">{props.unset}</option>
				<For each={props.choices}>
					{({ value, label }) => <option value={value}>{label}</option>}
				</For>
			</select>
		</label>
	);
}
