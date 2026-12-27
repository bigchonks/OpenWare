import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import {
	acceptColumns,
	appliedChoices,
	type ColumnSettings,
	chosenPreset,
	closeColumns,
	isSettingColumns,
	mostCount,
	namedPresets,
	openedColumns,
	withCount,
	withEqualWidth,
	withPreset,
	withTypedColumn,
} from "../state.ts";
import { ColumnRows } from "./column-rows.tsx";
import "./columns-dialog.css";

/** Asks how many columns the text is set in, how wide they are and which part of the document that is for. */
export function ColumnsDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal<ColumnSettings>(openedColumns());
	const change = (changed: Partial<ColumnSettings>) => setSettings({ ...settings(), ...changed });
	const isSingle = () => settings().count === 1;
	return (
		<DefineDialog
			open={isSettingColumns()}
			title={t("columns.menu")}
			isWide={true}
			onOpen={() => setSettings(openedColumns())}
			onAccept={() => void acceptColumns(props.session, settings())}
			onClose={closeColumns}
		>
			<div class="columns-dialog__presets">
				<RadioChoices
					label={t("columns.presets")}
					choices={namedPresets()}
					chosen={chosenPreset(settings()) ?? ""}
					hasHeading={true}
					onChoose={(preset) => setSettings(withPreset(settings(), preset))}
				/>
			</div>
			<div class="columns-dialog__pair">
				<LengthField
					label={t("columns.count")}
					unit=""
					value={settings().count}
					range={[1, mostCount(settings())]}
					step={1}
					onType={(count) => setSettings(withCount(settings(), count))}
				/>
				<TickBox
					label={t("columns.line-between")}
					checked={settings().lineBetween}
					disabled={isSingle()}
					onChange={(lineBetween) => change({ lineBetween })}
				/>
			</div>
			<ColumnRows
				columns={settings().columns}
				isEqual={settings().equalWidth}
				onType={(typed) => setSettings(withTypedColumn(settings(), typed))}
			/>
			<div class="columns-dialog__switch">
				<TickBox
					label={t("columns.equal-width")}
					checked={settings().equalWidth}
					disabled={isSingle()}
					onChange={(isEqual) => setSettings(withEqualWidth(settings(), isEqual))}
				/>
			</div>
			<div class="columns-dialog__pair">
				<ListSetting
					label={t("columns.apply-to")}
					choices={appliedChoices()}
					chosen={settings().applyTo}
					nameOf={(applyTo) => t(`columns.apply-${applyTo}`)}
					onChoose={(applyTo) => change({ applyTo })}
				/>
				<TickBox
					label={t("columns.start-new-column")}
					checked={settings().startNewColumn}
					disabled={settings().applyTo !== "This point forward"}
					onChange={(startNewColumn) => change({ startNewColumn })}
				/>
			</div>
		</DefineDialog>
	);
}
