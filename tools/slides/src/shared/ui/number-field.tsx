import { createEffect, createSignal } from "solid-js";
import { t } from "../../text.ts";
import "./number-field.css";

/** What a field's number counts. */
interface Unit {
	readonly name: "cm" | "in" | "pt" | "percent" | "degrees" | "kelvin" | "seconds";
	/** How many of what the field holds it is, such as points for a length. */
	readonly points: number;
	/** What one press of a field's arrows adds, in the unit. */
	readonly step: number;
}

/** A number as its field reads, with `decimals` at most. */
function written(value: number | null, decimals = 2): string {
	const size = 10 ** decimals;
	return value === null ? "" : String(Math.round(value * size) / size);
}

/**
 * A field for a number from `least`, or 0, to `most`, blank for null. A length is in points and shows in
 * `unit`; a number without a unit shows as it is. What is being typed stays as typed until the focus leaves.
 * `onChange` is told each number as it is typed, and `onCommit` the one a person settles on.
 */
export function NumberField(props: {
	label: string;
	value: number | null;
	least?: number;
	most: number;
	unit?: Unit | undefined;
	/** What one press of the arrows adds to a number without a unit. */
	step?: number;
	/** How many decimals the number shows at most, or 2. */
	decimals?: number;
	disabled?: boolean;
	/** Takes the focus each time that this turns true, or tells so again. */
	isAskedFor?: boolean;
	onChange?: (value: number | undefined) => void;
	onCommit?: (value: number | undefined) => void;
}) {
	const [isTyping, setTyping] = createSignal(false);
	let input: HTMLInputElement | undefined;
	const size = () => props.unit?.points ?? 1;
	createEffect(() => {
		const text = written(props.value === null ? null : props.value / size(), props.decimals);
		if (!isTyping() && input !== undefined) input.value = text;
	});
	createEffect(() => {
		if (props.isAskedFor) input?.focus();
	});
	const held = (shown: number) => {
		// Rounded, as a length turned into points is off by the smallest fraction.
		const value = Math.round(shown * size() * 1000) / 1000;
		return Number.isNaN(value) ? undefined : value;
	};
	const type = (shown: number) => {
		setTyping(true);
		props.onChange?.(held(shown));
	};
	const commit = (shown: number) => {
		if (props.onCommit === undefined) return;
		props.onCommit(held(shown));
		// The number that the command made of it shows at once, such as 315 for -45 degrees.
		setTyping(false);
	};
	return (
		<label class="field number-field">
			{props.label}
			<span class="number-field__box">
				<input
					ref={input}
					type="number"
					min={written((props.least ?? 0) / size())}
					max={written(props.most / size())}
					step={props.unit?.step ?? props.step ?? 0.1}
					disabled={props.disabled}
					onInput={(event) => type(event.currentTarget.valueAsNumber)}
					onChange={(event) => commit(event.currentTarget.valueAsNumber)}
					onBlur={() => setTyping(false)}
				/>
				<span class="number-field__unit" aria-hidden="true">
					{props.unit && t(`unit.${props.unit.name}`)}
				</span>
			</span>
		</label>
	);
}
