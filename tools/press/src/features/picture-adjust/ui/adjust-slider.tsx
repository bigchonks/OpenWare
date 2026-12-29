import { createEffect, createSignal, on } from "solid-js";
import { NumberBox } from "../../../shared/ui/number-box.tsx";
import { t } from "../../../text.ts";
import { ADJUSTMENT_RANGES, type Adjustment } from "../state.ts";
import "./adjust-slider.css";

/** One value of a picture beside its name, with a slider and a box that both set it. */
export function AdjustSlider(props: {
	name: Adjustment;
	/** The value, or null where the selected pictures differ. */
	value: number | null;
	unit: string;
	step?: number;
	disabled: boolean;
	/** Gets the value once the slider is let go or the box is left. */
	onChange: (value: number) => void;
}) {
	const label = () => t(`picture-adjust.${props.name}`);
	const [least, most] = ADJUSTMENT_RANGES[props.name];
	/** Where the slider is while it is dragged. */
	const [dragged, setDragged] = createSignal<number>();
	createEffect(on([() => props.value, () => props.disabled], () => setDragged(undefined)));
	const shown = () => dragged() ?? props.value ?? undefined;
	const change = (value: number) => {
		setDragged(undefined);
		if (!Number.isNaN(value)) props.onChange(value);
	};
	return (
		<div class="adjust-slider">
			<span class="adjust-slider__name" aria-hidden="true">
				{label()}
			</span>
			<input
				type="range"
				class="adjust-slider__range"
				aria-label={label()}
				aria-valuetext={`${shown() ?? ""} ${props.unit}`}
				min={least}
				max={most}
				step={props.step ?? 1}
				value={shown() ?? least}
				disabled={props.disabled}
				onInput={(event) => setDragged(event.currentTarget.valueAsNumber)}
				onChange={(event) => change(event.currentTarget.valueAsNumber)}
			/>
			<NumberBox
				label={label()}
				unit={props.unit}
				value={shown()}
				least={least}
				most={most}
				step={props.step ?? 1}
				disabled={props.disabled}
				onChange={change}
			/>
		</div>
	);
}
