import { lengthUnit } from "../../model/length-unit.ts";
import { NumberBox } from "./number-box.tsx";
import "./unit-field.css";

/** A length of a task pane beside its name, shown in the unit of the options and given in points. */
export function UnitField(props: {
	label: string;
	value: number;
	range: readonly [least: number, most: number];
	disabled: boolean;
	/** Gets the length once it is typed or stepped to, to a thousandth of a point. */
	onChange: (points: number) => void;
}) {
	/** An empty box sets nothing, and reads as before once it is left. */
	const change = (length: number) => {
		const points = Number((length * lengthUnit().points).toFixed(3));
		if (!Number.isNaN(points)) props.onChange(points);
	};
	return (
		<div class="unit-field">
			<span aria-hidden="true">{props.label}</span>
			<NumberBox
				label={props.label}
				unit={lengthUnit().sign}
				value={props.value / lengthUnit().points}
				least={props.range[0] / lengthUnit().points}
				most={props.range[1] / lengthUnit().points}
				step={lengthUnit().step}
				disabled={props.disabled}
				onChange={change}
			/>
		</div>
	);
}
