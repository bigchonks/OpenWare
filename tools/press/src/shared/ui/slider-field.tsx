import { createEffect, createSignal, on } from "solid-js";
import { NumberBox } from "./number-box.tsx";
import "./slider-field.css";

/** A number beside its name, with a slider and a box that both set it. */
export function SliderField(props: {
	label: string;
	/** The value, or null where the selected objects differ. */
	value: number | null;
	range: readonly [number, number];
	unit: string;
	step?: number;
	disabled?: boolean;
	/** Gets what is typed in the box at each key, not a number for an empty one. */
	onType?: (value: number) => void;
	/** Gets the value once the slider is let go or the box is left. */
	onChange: (value: number) => void;
}) {
	/** Where the slider is while it is dragged. */
	const [dragged, setDragged] = createSignal<number>();
	createEffect(on([() => props.value, () => props.disabled], () => setDragged(undefined)));
	const shown = () => dragged() ?? props.value ?? undefined;
	/** Where the slider stands: at its start while there is no number. */
	const place = () => (Number.isFinite(shown()) ? shown() : props.range[0]);
	const change = (value: number) => {
		setDragged(undefined);
		if (!Number.isNaN(value)) props.onChange(value);
	};
	return (
		<div class="slider-field">
			<span class="slider-field__name" aria-hidden="true">
				{props.label}
			</span>
			<input
				type="range"
				class="slider-field__range"
				aria-label={props.label}
				aria-valuetext={`${shown() ?? ""} ${props.unit}`}
				min={props.range[0]}
				max={props.range[1]}
				step={props.step ?? 1}
				value={place()}
				disabled={props.disabled}
				onInput={(event) => setDragged(event.currentTarget.valueAsNumber)}
				onChange={(event) => change(event.currentTarget.valueAsNumber)}
			/>
			<NumberBox
				label={props.label}
				unit={props.unit}
				value={shown()}
				least={props.range[0]}
				most={props.range[1]}
				step={props.step ?? 1}
				disabled={props.disabled}
				onType={(value) => props.onType?.(value)}
				onChange={change}
			/>
		</div>
	);
}
