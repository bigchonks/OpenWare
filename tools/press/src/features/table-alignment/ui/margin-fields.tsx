import { For } from "solid-js";
import { CELL_SIDES, type Sides } from "../../../model/cell-sides.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { t } from "../../../text.ts";
import { MARGIN_RANGE } from "../state.ts";
import "./margin-fields.css";

/** The margins above, below and beside the text of cells, under a heading. */
export function MarginFields(props: {
	heading: string;
	margins: Sides<number>;
	disabled?: boolean;
	onType: (typed: Partial<Sides<number>>) => void;
}) {
	return (
		<fieldset class="margin-fields">
			<legend>{props.heading}</legend>
			<For each={CELL_SIDES}>
				{(side) => (
					<LengthField
						label={t(`table-alignment.${side}`)}
						unit={t("paragraph.centimetres")}
						value={props.margins[side]}
						range={MARGIN_RANGE}
						scale={POINTS_PER_CENTIMETRE}
						step={0.1}
						disabled={props.disabled ?? false}
						onType={(length) => props.onType({ [side]: length })}
					/>
				)}
			</For>
		</fieldset>
	);
}
