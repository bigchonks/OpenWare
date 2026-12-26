import { NumberBox } from "../../../shared/ui/number-box.tsx";

/** A number of the dialog under its name, shown in a unit that is `scale` of the points or lines the command takes. */
export function LengthField(props: {
	label: string;
	unit: string;
	/** The value in what the command takes, or null while it is blank. */
	value: number | null;
	range: readonly [least: number, most: number];
	scale?: number;
	step: number;
	disabled?: boolean;
	onType: (value: number) => void;
}) {
	const scale = () => props.scale ?? 1;
	return (
		<div class="field">
			<span aria-hidden="true">{props.label}</span>
			<NumberBox
				label={props.label}
				unit={props.unit}
				value={props.value === null ? undefined : props.value / scale()}
				least={props.range[0] / scale()}
				most={props.range[1] / scale()}
				step={props.step}
				disabled={props.disabled ?? false}
				onType={(value) => props.onType(value * scale())}
			/>
		</div>
	);
}
