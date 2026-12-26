import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { MOST_START } from "../../../model/page-numbering.ts";
import { styleLabel } from "../../../model/style-list.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { NumberBox } from "../../../shared/ui/number-box.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import {
	acceptNumbers,
	CHAPTER_STYLES,
	closeNumberFormat,
	FORMATS,
	isNumberingPages,
	NUMBERINGS,
	type NumberSettings,
	numberExamples,
	openedNumbers,
	SEPARATORS,
	START_AT,
	USUAL_START,
} from "../state.ts";
import "./page-number-format-dialog.css";

interface SettingsProps {
	readonly settings: NumberSettings;
	readonly onChange: (changed: Partial<NumberSettings>) => void;
}

/** Whether chapter numbers stand before the page numbers, and which. */
function ChapterSettings(props: SettingsProps) {
	return (
		<>
			<div class="page-number-format__switch">
				<TickBox
					label={t("page-number-formats.chapter")}
					checked={props.settings.chapter}
					onChange={(chapter) => props.onChange({ chapter })}
				/>
			</div>
			<div class="page-number-format__chapter">
				<ListSetting
					label={t("page-number-formats.chapter-style")}
					choices={CHAPTER_STYLES}
					chosen={props.settings.chapterStyle}
					nameOf={styleLabel}
					disabled={!props.settings.chapter}
					onChoose={(chapterStyle) => props.onChange({ chapterStyle })}
				/>
				<ListSetting
					label={t("page-number-formats.separator")}
					choices={SEPARATORS}
					chosen={props.settings.separator}
					nameOf={(separator) => t(`page-number-formats.separator-${separator}`)}
					disabled={!props.settings.chapter}
					onChoose={(separator) => props.onChange({ separator })}
				/>
			</div>
			<p class="page-number-format__examples">{numberExamples(props.settings)}</p>
		</>
	);
}

/** Whether the numbers go on from the section before or start anew, with the first number beside that. */
function StartSettings(props: SettingsProps) {
	const choose = (numbering: NumberSettings["numbering"]) =>
		props.onChange({ numbering, startAt: numbering === START_AT ? USUAL_START : undefined });
	return (
		<div class="page-number-format__start">
			<RadioChoices
				label={t("page-number-formats.numbering")}
				choices={NUMBERINGS.map((each) => [each, t(`page-number-formats.numbering-${each}`)])}
				chosen={props.settings.numbering}
				hasHeading={true}
				onChoose={choose}
			/>
			<NumberBox
				label={t("page-number-formats.numbering-Start at")}
				unit=""
				value={props.settings.startAt}
				least={0}
				most={MOST_START}
				step={1}
				onType={(startAt) => props.onChange({ numbering: START_AT, startAt })}
			/>
		</div>
	);
}

/** Asks how the pages of the selected sections are numbered, and stays open on a problem with it. */
export function PageNumberFormatDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal<NumberSettings>(openedNumbers());
	const change = (changed: Partial<NumberSettings>) => setSettings({ ...settings(), ...changed });
	return (
		<DefineDialog
			open={isNumberingPages()}
			title={t("page-number-formats.title")}
			onOpen={() => setSettings(openedNumbers())}
			onAccept={() => void acceptNumbers(props.session, settings())}
			onClose={closeNumberFormat}
		>
			<ListSetting
				label={t("page-number-formats.format")}
				choices={FORMATS}
				chosen={settings().format}
				nameOf={(format) => t(`page-number-formats.format-${format}`)}
				onChoose={(format) => change({ format })}
			/>
			<ChapterSettings settings={settings()} onChange={change} />
			<StartSettings settings={settings()} onChange={change} />
		</DefineDialog>
	);
}
