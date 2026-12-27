import { openCellOptions } from "../../../model/table-options-dialog.ts";
import { CELL_ANCHORS } from "../../../model/table-properties.ts";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { t } from "../../../text.ts";
import type { TabProps } from "../state.ts";
import "./cell-tab.css";

import { WidthSetting } from "./width-setting.tsx";

/** How wide the selected cells are, and where their text stands in them. */
export function CellTab(props: TabProps) {
	return (
		<>
			<WidthSetting
				name="cellWidth"
				width={props.shown.cellWidth}
				onType={(cellWidth) => props.onType({ cellWidth })}
			/>
			<RadioChoices
				label={t("table-properties.vertical-alignment")}
				hasHeading={true}
				choices={CELL_ANCHORS.map((each) => [each, t(`table-properties.${each}`)] as const)}
				chosen={props.shown.verticalAlign}
				onChoose={(verticalAlign) => props.onType({ verticalAlign })}
			/>
			<button type="button" class="cell-tab__options" onClick={openCellOptions}>
				{t("table-properties.options")}
			</button>
		</>
	);
}
