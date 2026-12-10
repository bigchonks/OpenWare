import { For } from "solid-js";
import { translate } from "../../text.ts";

/** A combobox named `label` of `modes`, each an id and its name in English, with `chosen` selected; choosing one passes its id on. */
export function ModeSelect(props: {
	label: string;
	modes: [id: string, name: string][];
	chosen: string;
	onChoose: (id: string) => void;
}) {
	return (
		<select
			aria-label={props.label}
			onChange={(event) => props.onChoose(event.currentTarget.value)}
		>
			<For each={props.modes}>
				{([id, name]) => (
					<option value={id} selected={id === props.chosen}>
						{translate(name)}
					</option>
				)}
			</For>
		</select>
	);
}
