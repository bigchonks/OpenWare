import { createSignal } from "solid-js";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import {
	languageLabel,
	SEPARATORS,
	type SortSettings,
	selectedColumn,
	sortLanguages,
} from "../state.ts";

/** Asks what parts fields, and whose alphabet and what cells are sorted. It hands its settings back to Sort Text. */
export function SortOptionsDialog(props: {
	open: boolean;
	settings: SortSettings;
	onAccept: (settings: SortSettings) => void;
	onClose: () => void;
}) {
	const [settings, setSettings] = createSignal(props.settings);
	const change = (changed: Partial<SortSettings>) => setSettings({ ...settings(), ...changed });
	return (
		<SettingDialog
			open={props.open}
			title={t("sort.options-title")}
			onOpen={() => setSettings(props.settings)}
			onAccept={() => props.onAccept(settings())}
			onClose={props.onClose}
		>
			<RadioChoices
				label={t("sort.separate")}
				hasHeading={true}
				choices={SEPARATORS.map((each) => [each, t(`sort.separator-${each}`)] as const)}
				chosen={settings().separator}
				onChoose={(separator) => change({ separator })}
			/>
			<label class="field">
				{t("sort.other-separator")}
				<input
					class="sort-dialog__separator"
					maxLength={2}
					value={settings().otherSeparator}
					disabled={settings().separator !== "Other"}
					onInput={(event) => change({ otherSeparator: event.currentTarget.value })}
				/>
			</label>
			<div class="sort-dialog__ticks">
				<TickBox
					label={t("sort.column-only")}
					checked={settings().columnOnly}
					disabled={selectedColumn() === undefined}
					onChange={(columnOnly) => change({ columnOnly })}
				/>
				<TickBox
					label={t("sort.case-sensitive")}
					checked={settings().caseSensitive}
					onChange={(caseSensitive) => change({ caseSensitive })}
				/>
			</div>
			<ListSetting
				label={t("sort.language")}
				choices={sortLanguages()}
				chosen={settings().language}
				nameOf={languageLabel}
				onChoose={(language) => change({ language })}
			/>
		</SettingDialog>
	);
}
