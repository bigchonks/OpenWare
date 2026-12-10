import { For } from "solid-js";
import type { EffectField } from "../../../model/effect.ts";
import { translate } from "../../../text.ts";

/** A setting that is a choice among radio buttons, each passing on its value when chosen. */
export function RadioField(props: {
	field: EffectField;
	value: unknown;
	onChange: (value: unknown) => void;
}) {
	return (
		<fieldset class="effect-dialog__radios">
			<legend>{translate(props.field.label)}</legend>
			<For each={props.field.options}>
				{([value, label]) => (
					<label class="effect-dialog__check">
						<input
							type="radio"
							name={props.field.arg}
							checked={value === String(props.value)}
							onChange={() => props.onChange(value)}
						/>
						{translate(label)}
					</label>
				)}
			</For>
		</fieldset>
	);
}
