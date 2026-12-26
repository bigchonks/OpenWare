import { For, type JSX, Show } from "solid-js";

/** A setting of a dialog with a value from a list. */
export function ListSetting<Choice extends string | number>(props: {
	label: string;
	choices: readonly Choice[];
	/** The value it has, or null while it is blank. */
	chosen: Choice | null;
	nameOf: (choice: Choice) => string;
	disabled?: boolean;
	/** Whether a choice cannot be taken now. */
	isDisabled?: (choice: Choice) => boolean;
	onChoose: (choice: Choice) => void;
}): JSX.Element {
	const choose = (value: string) => {
		const choice = props.choices.find((each) => String(each) === value);
		if (choice !== undefined) props.onChoose(choice);
	};
	return (
		<label class="field">
			{props.label}
			<select disabled={props.disabled} onChange={(event) => choose(event.currentTarget.value)}>
				<Show when={props.chosen === null}>
					<option value="" selected hidden />
				</Show>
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
