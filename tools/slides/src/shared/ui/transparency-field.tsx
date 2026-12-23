import { t } from "../../text.ts";
import "./transparency-field.css";

const MOST = 100;

/**
 * How transparent a colour is, as a slider and a number that move together. `onInput` is told each
 * value as it changes, and `onCommit` the one a person settles on.
 */
export function TransparencyField(props: {
	value: number;
	disabled?: boolean;
	onInput: (value: number) => void;
	onCommit?: (value: number) => void;
}) {
	const isShare = (value: number) => value >= 0 && value <= MOST;
	const change = ({ valueAsNumber }: HTMLInputElement) => {
		if (isShare(valueAsNumber)) props.onInput(valueAsNumber);
	};
	const commit = (input: HTMLInputElement) => {
		if (isShare(input.valueAsNumber)) props.onCommit?.(input.valueAsNumber);
		else input.value = String(props.value);
	};
	const input = (type: "range" | "number") => (
		<input
			type={type}
			min="0"
			max={MOST}
			aria-label={t("colours.transparency")}
			value={props.value}
			disabled={props.disabled}
			onInput={(event) => change(event.currentTarget)}
			onChange={(event) => commit(event.currentTarget)}
		/>
	);
	return (
		<div class="transparency-field">
			<span aria-hidden="true">{t("colours.transparency")}</span>
			{input("range")}
			{input("number")}
			<span aria-hidden="true">%</span>
		</div>
	);
}
