import { createEffect, createSignal } from "solid-js";
import { t } from "../../../text.ts";
import type { LengthUnit } from "../logic/length-unit.ts";
import "./number-field.css";

/** A number as its field reads, with two decimals at most. */
function written(value: number | null): string {
	return value === null ? "" : String(Math.round(value * 100) / 100);
}

/**
 * A field for a number from 0 to `most`, blank for null. A length is in points and shows in `unit`;
 * a number without a unit shows as it is. What is being typed stays as typed until the focus leaves.
 */
export function NumberField(props: {
	label: string;
	value: number | null;
	most: number;
	unit?: LengthUnit | undefined;
	disabled?: boolean;
	onChange: (value: number | undefined) => void;
}) {
	const [isTyping, setTyping] = createSignal(false);
	let input: HTMLInputElement | undefined;
	const size = () => props.unit?.points ?? 1;
	createEffect(() => {
		const text = written(props.value === null ? null : props.value / size());
		if (!isTyping() && input !== undefined) input.value = text;
	});
	const type = (shown: number) => {
		setTyping(true);
		// Rounded, as a length turned into points is off by the smallest fraction.
		const value = Math.round(shown * size() * 1000) / 1000;
		props.onChange(Number.isNaN(value) ? undefined : value);
	};
	return (
		<label class="field number-field">
			{props.label}
			<span class="number-field__box">
				<input
					ref={input}
					type="number"
					min="0"
					max={written(props.most / size())}
					step={props.unit?.step ?? 0.1}
					disabled={props.disabled}
					onInput={(event) => type(event.currentTarget.valueAsNumber)}
					onBlur={() => setTyping(false)}
				/>
				<span class="number-field__unit" aria-hidden="true">
					{props.unit && t(`unit.${props.unit.name}`)}
				</span>
			</span>
		</label>
	);
}
