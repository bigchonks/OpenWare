import { createEffect } from "solid-js";
import "./number-box.css";

/** How many decimals a number shows. */
const DECIMALS = 2;

/** A number as the box writes it, empty for none. */
function shownNumber(value: number | undefined): string {
	return Number.isFinite(value) ? String(Number(value?.toFixed(DECIMALS))) : "";
}

/** A box for a number with its unit after it. While it is typed in, it keeps what is typed as it is. */
export function NumberBox(props: {
	label: string;
	unit: string;
	value: number | undefined;
	least: number;
	most: number;
	step: number;
	disabled?: boolean | undefined;
	autofocus?: boolean | undefined;
	/** Gets what is typed at each key, not a number for an empty box. */
	onType?: (value: number) => void;
	/** Gets the number once it is typed or stepped to, not a number for an empty box. */
	onChange?: (value: number) => void;
}) {
	let input: HTMLInputElement | undefined;
	let isTyped = false;
	// The dialog gives a box the focus as it opens, before the effect below first runs.
	const opening = shownNumber(props.value);
	const show = () => {
		isTyped = false;
		if (input === undefined) return;
		input.value = shownNumber(props.value);
		if (input === document.activeElement) input.select();
	};
	createEffect(() => {
		const { value } = props;
		if (!isTyped) show();
		return value;
	});
	return (
		<span class="number-box">
			<input
				ref={input}
				type="number"
				aria-label={props.label}
				min={props.least}
				max={props.most}
				step={props.step}
				value={opening}
				disabled={props.disabled}
				autofocus={props.autofocus}
				onFocus={(event) => event.currentTarget.select()}
				onInput={(event) => {
					isTyped = true;
					props.onType?.(event.currentTarget.valueAsNumber);
				}}
				onChange={(event) => props.onChange?.(event.currentTarget.valueAsNumber)}
				onBlur={show}
			/>
			<span aria-hidden="true">{props.unit}</span>
		</span>
	);
}
