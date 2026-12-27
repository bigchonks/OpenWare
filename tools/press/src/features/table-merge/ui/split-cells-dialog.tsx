import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { MOST_COLUMNS, MOST_ROWS } from "../../../model/table-limits.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import {
	acceptSplit,
	closeSplitCells,
	hasSeveralCells,
	isSplitting,
	openedSplit,
	type SplitSettings,
} from "../state.ts";

/** Asks how many columns and rows the cursor's cell or the selected ones are split into. */
export function SplitCellsDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal<SplitSettings>(openedSplit());
	const change = (changed: Partial<SplitSettings>) => setSettings({ ...settings(), ...changed });
	return (
		<DefineDialog
			open={isSplitting()}
			title={t("table-merge.split-cells")}
			onOpen={() => setSettings(openedSplit())}
			onAccept={() => void acceptSplit(props.session, settings())}
			onClose={closeSplitCells}
		>
			<LengthField
				label={t("tables.columns")}
				unit=""
				value={settings().columns}
				range={[1, MOST_COLUMNS]}
				step={1}
				onType={(columns) => change({ columns })}
			/>
			<LengthField
				label={t("tables.rows")}
				unit=""
				value={settings().rows}
				range={[1, MOST_ROWS]}
				step={1}
				onType={(rows) => change({ rows })}
			/>
			<TickBox
				label={t("table-merge.merge-first")}
				checked={settings().merge}
				disabled={!hasSeveralCells()}
				onChange={(merge) => change({ merge })}
			/>
		</DefineDialog>
	);
}
