import { createUniqueId, For, type JSX, Show } from "solid-js";
import "./radio-choices.css";

/** A question of a dialog, as radio buttons one below another. */
export function RadioChoices<Choice extends string>(props: {
	label: string;
	/** The choices, each with its name. */
	choices: readonly (readonly [Choice, string])[];
	chosen: string;
	/** Whether the question shows above them, as where a dialog has several. */
	hasHeading?: boolean;
	/** Draws how a choice looks, after its name. */
	sampleOf?: (choice: Choice) => JSX.Element;
	disabled?: boolean;
	/** The choices that cannot be made now. */
	unavailable?: readonly Choice[];
	onChoose: (choice: Choice) => void;
	/** Accepts the dialog on Enter, for one that does not do so itself. */
	onAccept?: () => void;
}) {
	const name = createUniqueId();
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || props.onAccept === undefined) return;
		event.preventDefault();
		props.onAccept();
	};
	return (
		<fieldset
			class="radio-choices"
			aria-label={props.hasHeading ? undefined : props.label}
			disabled={props.disabled}
			onKeyDown={onKeyDown}
		>
			<Show when={props.hasHeading}>
				<legend>{props.label}</legend>
			</Show>
			<For each={props.choices}>
				{([choice, label]) => (
					<label>
						<input
							type="radio"
							name={name}
							checked={props.chosen === choice}
							disabled={props.unavailable?.includes(choice)}
							onChange={() => props.onChoose(choice)}
						/>
						{label}
						{props.sampleOf?.(choice)}
					</label>
				)}
			</For>
		</fieldset>
	);
}
