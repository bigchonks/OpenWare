import { For, type JSX } from "solid-js";

/** A setting of a dialog with a value from a list. */
export function ListSetting<Choice extends string | number>(props: {
	label: string;
	choices: readonly Choice[];
	chosen: Choice;
	nameOf: (choice: Choice) => string;
	/** Whether a choice cannot be taken now. */
	isDisabled?: (choice: Choice) => boolean;
	onChoose: (choice: Choice) => void;
}): JSX.Element {
	const choose = (index: number) => {
		const choice = props.choices[index];
		if (choice !== undefined) props.onChoose(choice);
	};
	return (
		<label class="field">
			{props.label}
			<select onChange={(event) => choose(event.currentTarget.selectedIndex)}>
				<For each={props.choices}>
					{(choice) => (
						<option
							value={choice}
							selected={choice === props.chosen}
							disabled={props.isDisabled?.(choice)}
						>
							{props.nameOf(choice)}
						</option>
					)}
				</For>
			</select>
		</label>
	);
}
