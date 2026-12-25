import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, For, Show } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { type CommandState, runCommand } from "../../../model/command-actions.ts";
import { MOST_POINTS } from "../../../model/size-objects.ts";
import { MARGIN_SIDES, TEXT_ANCHORS, TEXT_DIRECTIONS } from "../../../model/text-body.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { NumberBox } from "../../../shared/ui/number-box.tsx";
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
	/** Sets a margin given in centimetres, to a thousandth of a point. An empty box sets none, and reads as before once it is left. */
	const setMargin = (side: string, centimetres: number) => {
		const points = Number((centimetres * POINTS_PER_CENTIMETRE).toFixed(3));
		if (!Number.isNaN(points)) change({ [side]: points });
	};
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
					<div class="text-box-section__margin">
						<span aria-hidden="true">{t(`text-boxes.margin-${side}`)}</span>
						<NumberBox
							label={t(`text-boxes.margin-${side}`)}
							unit={t("text-boxes.centimetres")}
							value={props.settings[side] / POINTS_PER_CENTIMETRE}
							least={0}
							most={MOST_POINTS / POINTS_PER_CENTIMETRE}
							step={0.1}
							disabled={props.isLocked(BODY)}
							onChange={(centimetres) => setMargin(side, centimetres)}
						/>
					</div>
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
