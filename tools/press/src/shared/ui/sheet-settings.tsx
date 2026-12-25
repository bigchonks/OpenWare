import {
	PER_SHEET,
	type SheetSettings as Settings,
	SHEET_PAPERS,
} from "../../model/sheet-layout.ts";
import { t } from "../../text.ts";
import { ListSetting } from "./list-setting.tsx";

/** How a dialog has pages put on sheets: how many on each, and the paper they are scaled to. */
export function SheetSettings(props: {
	settings: Settings;
	onChange: (changed: Partial<Settings>) => void;
}) {
	return (
		<>
			<ListSetting
				label={t("export.per-sheet")}
				choices={PER_SHEET}
				chosen={props.settings.perSheet}
				nameOf={String}
				onChoose={(perSheet) => props.onChange({ perSheet })}
			/>
			<ListSetting
				label={t("export.paper")}
				choices={SHEET_PAPERS}
				chosen={props.settings.paper}
				nameOf={(paper) => (paper === "none" ? t("export.no-scaling") : paper)}
				onChoose={(paper) => props.onChange({ paper })}
			/>
		</>
	);
}
