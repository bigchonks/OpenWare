import { Index } from "solid-js";
import { lengthUnit } from "../../../model/length-unit.ts";
import { NumberBox } from "../../../shared/ui/number-box.tsx";
import { t } from "../../../text.ts";
import type { ColumnWidth } from "../logic/equal-columns.ts";
import type { TypedColumn } from "../logic/retyped-columns.ts";
import { LENGTHS } from "../state.ts";
import "./column-rows.css";

/** A box for a width or a space. */
function LengthBox(props: {
	label: string;
	value: number;
	disabled: boolean;
	onType: (points: number) => void;
}) {
	return (
		<NumberBox
			label={props.label}
			unit={lengthUnit().sign}
			value={props.value / lengthUnit().points}
			least={LENGTHS[0] / lengthUnit().points}
			most={LENGTHS[1] / lengthUnit().points}
			step={lengthUnit().step}
			disabled={props.disabled}
			onType={(length) => props.onType(length * lengthUnit().points)}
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
