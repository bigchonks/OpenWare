import { createEffect, createSignal } from "solid-js";
import { clockSeconds } from "../logic/clock-seconds.ts";
import { clockText } from "../logic/clock-text.ts";

/** What one press of an arrow key adds, in seconds. */
const STEP = 1;

/** What the arrow keys do to the time, by key. */
const STEPS: Readonly<Record<string, number>> = { ArrowUp: STEP, ArrowDown: -STEP };

/** The time after a press of a key, from 0 to `most` seconds, or undefined for a key that does not change it. */
function steppedTime(key: string, seconds: number, most: number): number | undefined {
	const change = STEPS[key];
	return change === undefined ? undefined : Math.min(most, Math.max(0, seconds + change));
}

/**
 * A field for a time from 0 to `most` seconds, shown as minutes and seconds. What is being typed
 * stays as typed until the focus leaves. `onChange` is told each time as it is typed, or undefined
 * for what is none.
 */
export function ClockField(props: {
	label: string;
	seconds: number;
	most: number;
	onChange: (seconds: number | undefined) => void;
}) {
	const [isTyping, setTyping] = createSignal(false);
	let input: HTMLInputElement | undefined;
	const known = () => (Number.isNaN(props.seconds) ? undefined : props.seconds);
	const text = () => clockText(known() ?? 0);
	createEffect(() => {
		const shown = text();
		if (!isTyping() && input !== undefined) input.value = shown;
	});
	const type = (typed: string) => {
		setTyping(true);
		props.onChange(clockSeconds(typed));
	};
	const leave = () => {
		// What tells no time goes as the field shows 0 in its place.
		if (known() === undefined) props.onChange(0);
		setTyping(false);
	};
	const step = (event: KeyboardEvent) => {
		const stepped = steppedTime(event.key, known() ?? 0, props.most);
		if (stepped === undefined) return;
		event.preventDefault();
		setTyping(false);
		props.onChange(stepped);
	};
	return (
		<input
			ref={input}
			type="text"
			role="spinbutton"
			inputmode="decimal"
			autocomplete="off"
			aria-label={props.label}
			aria-valuemin={0}
			aria-valuemax={props.most}
			aria-valuenow={known()}
			aria-valuetext={text()}
			onInput={(event) => type(event.currentTarget.value)}
			onKeyDown={step}
			onBlur={leave}
		/>
	);
}
