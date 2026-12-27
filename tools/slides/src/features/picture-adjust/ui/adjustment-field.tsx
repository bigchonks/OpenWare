import { createSignal } from "solid-js";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import "./adjustment-field.css";

/** A setting of a picture as a slider and a number that move together, blank for null. `onCommit` is told the value that a person settles on. */
export function AdjustmentField(props: {
	label: string;
	value: number | null;
	least: number;
	most: number;
	unit: "percent" | "kelvin";
	step: number;
	/** Has the number take the focus. */
	isAskedFor: boolean;
	onCommit: (value: number) => void;
}) {
	/** Where the slider is while it is dragged. */
	const [dragged, setDragged] = createSignal<number | null>(null);
	const shown = () => dragged() ?? props.value;
	const settle = (value: number | undefined) => {
		setDragged(null);
		if (value !== undefined) props.onCommit(value);
	};
	return (
		<div class="adjustment-field">
			<input
				type="range"
				class="adjustment-field__slider"
				aria-label={props.label}
				min={props.least}
				max={props.most}
				step={props.step}
				value={shown() ?? props.least}
				disabled={props.value === null}
				onInput={(event) => setDragged(event.currentTarget.valueAsNumber)}
				onChange={(event) => settle(event.currentTarget.valueAsNumber)}
			/>
			<NumberField
				label={props.label}
				value={shown()}
				least={props.least}
				most={props.most}
				unit={{ name: props.unit, points: 1, step: props.step }}
				disabled={props.value === null}
				isAskedFor={props.isAskedFor}
				onCommit={settle}
			/>
		</div>
	);
}
