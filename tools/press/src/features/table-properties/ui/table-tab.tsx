import { openBordersFor } from "../../../model/borders-dialog.ts";
import { openTableOptions } from "../../../model/table-options-dialog.ts";
import { TABLE_ALIGNMENTS, TABLE_WRAPPINGS } from "../../../model/table-properties.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { t } from "../../../text.ts";
import { MOVE_RANGE, type TabProps } from "../state.ts";

import "./table-tab.css";
import { WidthSetting } from "./width-setting.tsx";

/** How wide the whole table is, where it stands, and whether text goes round it. */
export function TableTab(props: TabProps & { onPositioning: () => void }) {
	const canIndent = () => props.shown.alignment === "left" && props.shown.wrapping === "none";
	return (
		<>
			<WidthSetting
				name="preferredWidth"
				width={props.shown.preferredWidth}
				onType={(preferredWidth) => props.onType({ preferredWidth })}
			/>
			<div class="table-tab__places">
				<RadioChoices
					label={t("table-properties.alignment")}
					hasHeading={true}
					choices={TABLE_ALIGNMENTS.map((each) => [each, t(`table-properties.${each}`)] as const)}
					chosen={props.shown.alignment}
					onChoose={(alignment) => props.onType({ alignment })}
				/>
				<LengthField
					label={t("table-properties.indent")}
					unit={t("paragraph.centimetres")}
					value={props.shown.indent}
					range={MOVE_RANGE}
					scale={POINTS_PER_CENTIMETRE}
					step={0.1}
					disabled={!canIndent()}
					onType={(indent) => props.onType({ indent })}
				/>
				<RadioChoices
					label={t("table-properties.wrapping")}
					hasHeading={true}
					choices={TABLE_WRAPPINGS.map((each) => [each, t(`table-properties.${each}`)] as const)}
					chosen={props.shown.wrapping}
					onChoose={(wrapping) => props.onType({ wrapping })}
				/>
				<button type="button" onClick={props.onPositioning}>
					{t("table-properties.positioning")}
				</button>
			</div>
			<div class="table-tab__more">
				<button type="button" onClick={() => openBordersFor("Table")}>
					{t("table-properties.borders")}
				</button>
				<button type="button" onClick={openTableOptions}>
					{t("table-properties.options")}
				</button>
			</div>
		</>
	);
}
