import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { type LevelIndents, NO_STOP, SUFFIXES } from "../../../model/level-indents.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { NumberBox } from "../../../shared/ui/number-box.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import {
	acceptIndents,
	closeListDialog,
	INDENT_RANGE,
	listDialog,
	openedIndents,
	POSITION_RANGE,
	positionName,
} from "../state.ts";
import "./list-indents-dialog.css";

interface SettingsProps {
	readonly settings: LevelIndents;
	readonly onChange: (changed: Partial<LevelIndents>) => void;
}

/** The tab stop after the label: whether there is one, and where. */
function StopSetting(props: SettingsProps) {
	const position = () => {
		const { tabStop } = props.settings;
		return tabStop === NO_STOP ? undefined : tabStop / POINTS_PER_CENTIMETRE;
	};
	const hasTab = () => props.settings.followNumberWith === "Tab character";
	return (
		<>
			<TickBox
				label={t("list-values.add-tab-stop")}
				checked={props.settings.tabStop !== NO_STOP}
				disabled={!hasTab()}
				onChange={(isAdded) =>
					props.onChange({ tabStop: isAdded ? props.settings.textIndent : NO_STOP })
				}
			/>
			<NumberBox
				label={t("list-values.tab-stop")}
				unit={t("paragraph.centimetres")}
				value={position()}
				least={POSITION_RANGE[0] / POINTS_PER_CENTIMETRE}
				most={POSITION_RANGE[1] / POINTS_PER_CENTIMETRE}
				step={0.1}
				disabled={!hasTab() || props.settings.tabStop === NO_STOP}
				onType={(centimetres) => props.onChange({ tabStop: centimetres * POINTS_PER_CENTIMETRE })}
			/>
		</>
	);
}

/** Asks where the labels and the text of the cursor's list level sit, and stays open on a problem with it. */
export function ListIndentsDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal<LevelIndents>(openedIndents());
	const change = (changed: Partial<LevelIndents>) => setSettings({ ...settings(), ...changed });
	return (
		<DefineDialog
			open={listDialog() === "indents"}
			title={t("list-values.adjust-indents")}
			onOpen={() => setSettings(openedIndents())}
			onAccept={() => void acceptIndents(props.session, settings())}
			onClose={closeListDialog}
		>
			<div class="list-indents-dialog">
				<LengthField
					label={positionName()}
					unit={t("paragraph.centimetres")}
					value={settings().numberPosition}
					range={POSITION_RANGE}
					scale={POINTS_PER_CENTIMETRE}
					step={0.1}
					onType={(numberPosition) => change({ numberPosition })}
				/>
				<LengthField
					label={t("list-values.text-indent")}
					unit={t("paragraph.centimetres")}
					value={settings().textIndent}
					range={INDENT_RANGE}
					scale={POINTS_PER_CENTIMETRE}
					step={0.1}
					onType={(textIndent) => change({ textIndent })}
				/>
				<ListSetting
					label={t("list-values.follow")}
					choices={SUFFIXES}
					chosen={settings().followNumberWith}
					nameOf={(suffix) => t(`list-values.follow-${suffix}`)}
					onChoose={(followNumberWith) => change({ followNumberWith })}
				/>
			</div>
			<div class="list-indents-dialog">
				<StopSetting settings={settings()} onChange={change} />
			</div>
		</DefineDialog>
	);
}
