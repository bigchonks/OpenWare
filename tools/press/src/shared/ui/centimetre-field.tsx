import { POINTS_PER_CENTIMETRE } from "../../model/units.ts";
import { t } from "../../text.ts";
import { NumberBox } from "./number-box.tsx";
import "./centimetre-field.css";

/** A length of a task pane beside its name, shown in centimetres and given in points. */
export function CentimetreField(props: {
	label: string;
	value: number;
	range: readonly [least: number, most: number];
	disabled: boolean;
	/** Gets the length once it is typed or stepped to, to a thousandth of a point. */
	onChange: (points: number) => void;
}) {
	/** An empty box sets nothing, and reads as before once it is left. */
	const change = (centimetres: number) => {
		const points = Number((centimetres * POINTS_PER_CENTIMETRE).toFixed(3));
		if (!Number.isNaN(points)) props.onChange(points);
	};
	return (
		<div class="centimetre-field">
			<span aria-hidden="true">{props.label}</span>
			<NumberBox
				label={props.label}
				unit={t("text-boxes.centimetres")}
				value={props.value / POINTS_PER_CENTIMETRE}
				least={props.range[0] / POINTS_PER_CENTIMETRE}
				most={props.range[1] / POINTS_PER_CENTIMETRE}
				step={0.1}
				disabled={props.disabled}
				onChange={change}
			/>
		</div>
	);
}
