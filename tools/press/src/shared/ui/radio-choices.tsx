import { createUniqueId, For } from "solid-js";
import "./radio-choices.css";

/** The one question of a dialog, as radio buttons one below another. Enter in them accepts the dialog. */
export function RadioChoices<Choice extends string>(props: {
	label: string;
	/** The choices, each with its name. */
	choices: readonly (readonly [Choice, string])[];
	chosen: string;
	onChoose: (choice: Choice) => void;
	onAccept: () => void;
}) {
	const name = createUniqueId();
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter") return;
		event.preventDefault();
		props.onAccept();
	};
	return (
		<fieldset class="radio-choices" aria-label={props.label} onKeyDown={onKeyDown}>
			<For each={props.choices}>
				{([choice, label]) => (
					<label>
						<input
							type="radio"
							name={name}
							checked={props.chosen === choice}
							onChange={() => props.onChoose(choice)}
						/>
						{label}
					</label>
				)}
			</For>
		</fieldset>
	);
}
