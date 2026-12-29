import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, For, Show } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { type CommandState, runCommand } from "../../../model/command-actions.ts";
import { MOST_POINTS } from "../../../model/size-objects.ts";
import { MARGIN_SIDES, TEXT_ANCHORS, TEXT_DIRECTIONS } from "../../../model/text-body.ts";
import { CentimetreField } from "../../../shared/ui/centimetre-field.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import {
	ALIGN,
	ANCHOR_NAMES,
	BODY,
	DIRECTION,
	DIRECTION_NAMES,
	sectionSettings,
} from "../state.ts";
import "./text-box-section.css";

type Settings = NonNullable<ReturnType<typeof sectionSettings>>;

/** The controls of the section, each of which changes the chosen shapes at once. */
function SectionFields(props: {
	settings: Settings;
	isLocked: (command: string) => boolean;
	onChange: (command: string, args: Arguments) => void;
}) {
	const change = (args: Arguments) => props.onChange(BODY, args);
	return (
		<>
			<ListSetting
				label={t("text-boxes.vertical-alignment")}
				choices={TEXT_ANCHORS}
				chosen={props.settings.alignment}
				nameOf={(each) => ANCHOR_NAMES[each]()}
				disabled={props.isLocked(ALIGN)}
				onChoose={(alignment) => props.onChange(ALIGN, { alignment })}
			/>
			<ListSetting
				label={t("text-boxes.text-direction")}
				choices={TEXT_DIRECTIONS}
				chosen={props.settings.direction}
				nameOf={(each) => DIRECTION_NAMES[each]()}
				disabled={props.isLocked(DIRECTION)}
				onChoose={(direction) => props.onChange(DIRECTION, { direction })}
			/>
			<TickBox
				label={t("text-boxes.no-rotate")}
				checked={props.settings.noRotate}
				disabled={props.isLocked(BODY)}
				onChange={(noRotate) => change({ noRotate })}
			/>
			<TickBox
				label={t("text-boxes.resize-to-fit")}
				checked={props.settings.resizeToFit}
				disabled={props.isLocked(BODY)}
				onChange={(resizeToFit) => change({ resizeToFit })}
			/>
			<For each={MARGIN_SIDES}>
				{(side) => (
					<CentimetreField
						label={t(`text-boxes.margin-${side}`)}
						value={props.settings[side]}
						range={[0, MOST_POINTS]}
						disabled={props.isLocked(BODY)}
						onChange={(points) => change({ [side]: points })}
					/>
				)}
			</For>
			<TickBox
				label={t("text-boxes.wrap-text")}
				checked={props.settings.wrapText}
				disabled={props.isLocked(BODY)}
				onChange={(wrapText) => change({ wrapText })}
			/>
		</>
	);
}

/** The Text Box section of the Format Shape pane, which follows the selection. */
export function TextBoxSection(props: { session: HeadlessSession; state: CommandState }) {
	const settings = createMemo(sectionSettings);
	return (
		<Show
			when={settings()}
			fallback={<p class="text-box-section__none">{t("text-boxes.none-selected")}</p>}
		>
			{(shown) => (
				<fieldset class="text-box-section">
					<legend>{t("text-boxes.menu")}</legend>
					<SectionFields
						settings={shown()}
						isLocked={(command) => props.state.disabled.includes(command)}
						onChange={(command, args) => void runCommand(props.session, command, args)}
					/>
				</fieldset>
			)}
		</Show>
	);
}
