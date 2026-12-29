import { lengthUnit } from "../../../model/length-unit.ts";
import { HEIGHT_RULES } from "../../../model/table-properties.ts";
import { DialogPart } from "../../../shared/ui/dialog-part.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { canRepeat, DISTANCE_RANGE, drawnHeight, type TabProps } from "../state.ts";

import { TurnButtons } from "./turn-buttons.tsx";

/** How high the selected rows are, and what they do where a page ends. */
export function RowTab(props: TabProps & { onTurn: (step: 1 | -1) => void }) {
	const isNone = () => props.shown.rowHeight === "none";
	const height = () => {
		const { rowHeight } = props.shown;
		return rowHeight === "none" ? drawnHeight() : rowHeight;
	};
	return (
		<>
			<DialogPart heading={t("table-properties.size")}>
				<TickBox
					label={t("table-properties.specify-height")}
					checked={!isNone()}
					onChange={(isSet) => props.onType({ rowHeight: isSet ? drawnHeight() : "none" })}
				/>
				<LengthField
					label={t("table-properties.height")}
					unit={lengthUnit().sign}
					value={height()}
					range={DISTANCE_RANGE}
					scale={lengthUnit().points}
					step={lengthUnit().step}
					disabled={isNone()}
					onType={(rowHeight) => props.onType({ rowHeight })}
				/>
				<ListSetting
					label={t("table-properties.height-rule")}
					choices={HEIGHT_RULES}
					chosen={props.shown.heightRule}
					nameOf={(rule) => t(`table-properties.${rule}`)}
					disabled={isNone()}
					onChoose={(heightRule) => props.onType({ heightRule })}
				/>
			</DialogPart>
			<DialogPart heading={t("table-properties.options")}>
				<TickBox
					label={t("table-properties.break-across-pages")}
					checked={props.shown.breakAcrossPages}
					onChange={(breakAcrossPages) => props.onType({ breakAcrossPages })}
				/>
				<TickBox
					label={t("table-properties.repeat-header")}
					checked={props.shown.repeatHeader}
					disabled={!canRepeat()}
					onChange={(repeatHeader) => props.onType({ repeatHeader })}
				/>
			</DialogPart>
			<TurnButtons line="row" onTurn={props.onTurn} />
		</>
	);
}
