import { Index } from "solid-js";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { NumberBox } from "../../../shared/ui/number-box.tsx";
import { t } from "../../../text.ts";
import type { ColumnWidth } from "../logic/equal-columns.ts";
import type { TypedColumn } from "../logic/retyped-columns.ts";
import { LENGTHS } from "../state.ts";
import "./column-rows.css";

/** A box for a width or a space, in centimetres. */
function LengthBox(props: {
	label: string;
	value: number;
	disabled: boolean;
	onType: (points: number) => void;
}) {
	return (
		<NumberBox
			label={props.label}
			unit={t("paragraph.centimetres")}
			value={props.value / POINTS_PER_CENTIMETRE}
			least={LENGTHS[0] / POINTS_PER_CENTIMETRE}
			most={LENGTHS[1] / POINTS_PER_CENTIMETRE}
			step={0.1}
			disabled={props.disabled}
			onType={(centimetres) => props.onType(centimetres * POINTS_PER_CENTIMETRE)}
		/>
	);
}

/** The width of each column and the space after it. While all are equal, the first row holds for the others. */
export function ColumnRows(props: {
	columns: readonly ColumnWidth[];
	isEqual: boolean;
	onType: (typed: TypedColumn) => void;
}) {
	const isFixed = (at: number) => props.columns.length === 1 || (props.isEqual && at > 0);
	const isLast = (at: number) => at === props.columns.length - 1;
	return (
		<div class="column-rows">
			<div class="column-rows__row column-rows__head" aria-hidden="true">
				<span>{t("columns.column")}</span>
				<span>{t("columns.width-heading")}</span>
				<span>{t("columns.spacing-heading")}</span>
			</div>
			<Index each={props.columns}>
				{(column, at) => (
					<div class="column-rows__row">
						<span aria-hidden="true">{at + 1}</span>
						<LengthBox
							label={t("columns.width", { number: at + 1 })}
							value={column().width}
							disabled={isFixed(at)}
							onType={(width) => props.onType({ at, width })}
						/>
						<LengthBox
							label={t("columns.spacing", { number: at + 1 })}
							value={column().spacing}
							disabled={isFixed(at) || isLast(at)}
							onType={(spacing) => props.onType({ at, spacing })}
						/>
					</div>
				)}
			</Index>
		</div>
	);
}
