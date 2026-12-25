import { createSignal, createUniqueId, For, type JSX, Show } from "solid-js";
import { PAGE_RANGES, PARITIES } from "../../../model/pdf-settings.ts";
import { PER_SHEET, SHEET_PAPERS } from "../../../model/sheet-layout.ts";
import type { Host } from "../../../model/write-file.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { t } from "../../../text.ts";
import {
	acceptExport,
	cancelExport,
	type ExportSettings,
	exporting,
	exportSettings,
	hasSelection,
	progress,
} from "../state.ts";
import "./export-dialog.css";

interface SettingsProps {
	readonly settings: ExportSettings;
	readonly onChange: (changed: Partial<ExportSettings>) => void;
}

/** What a PDF can hold besides the text, each with the key of its name. */
const INCLUDED = [
	["markup", "export.markup"],
	["bookmarks", "export.bookmarks"],
	["properties", "export.properties"],
	["tags", "export.tags"],
] as const;

/** The pages to export, as radio buttons, and the list of pages that the last of them takes. */
function RangeChoices(props: SettingsProps) {
	const name = createUniqueId();
	const example = createUniqueId();
	return (
		<fieldset class="export-dialog__group">
			<legend>{t("export.range")}</legend>
			<For each={PAGE_RANGES}>
				{(range) => (
					<label class="export-dialog__choice">
						<input
							type="radio"
							name={name}
							checked={props.settings.range === range}
							disabled={range === "selection" && !hasSelection()}
							onChange={() => props.onChange({ range })}
						/>
						{t(`export.range-${range}`)}
					</label>
				)}
			</For>
			<div class="export-dialog__pages">
				<input
					type="text"
					autocomplete="off"
					aria-label={t("export.pages")}
					aria-describedby={example}
					value={props.settings.pages}
					onInput={(event) => props.onChange({ range: "pages", pages: event.currentTarget.value })}
				/>
				<small id={example}>{t("export.pages-example")}</small>
			</div>
		</fieldset>
	);
}

/** A setting with a value from a list. */
function ListSetting<Choice extends string | number>(props: {
	label: string;
	choices: readonly Choice[];
	chosen: Choice;
	nameOf: (choice: Choice) => string;
	onChoose: (choice: Choice) => void;
}): JSX.Element {
	const choose = (index: number) => {
		const choice = props.choices[index];
		if (choice !== undefined) props.onChoose(choice);
	};
	return (
		<label class="field">
			{props.label}
			<select onChange={(event) => choose(event.currentTarget.selectedIndex)}>
				<For each={props.choices}>
					{(choice) => (
						<option value={choice} selected={choice === props.chosen}>
							{props.nameOf(choice)}
						</option>
					)}
				</For>
			</select>
		</label>
	);
}

/** Which pages of the range are exported, and how they are put on sheets. */
function PageOptions(props: SettingsProps) {
	return (
		<fieldset class="export-dialog__group">
			<legend>{t("export.options")}</legend>
			<ListSetting
				label={t("export.parity")}
				choices={PARITIES}
				chosen={props.settings.parity}
				nameOf={(parity) => t(`export.parity-${parity}`)}
				onChoose={(parity) => props.onChange({ parity })}
			/>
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
		</fieldset>
	);
}

/** What the PDF holds besides the text. */
function IncludedParts(props: SettingsProps) {
	return (
		<fieldset class="export-dialog__group">
			<legend>{t("export.include")}</legend>
			<For each={INCLUDED}>
				{([part, label]) => (
					<label class="export-dialog__choice">
						<input
							type="checkbox"
							checked={props.settings[part]}
							onChange={(event) => props.onChange({ [part]: event.currentTarget.checked })}
						/>
						{t(label)}
					</label>
				)}
			</For>
		</fieldset>
	);
}

/** Asks what to export as a PDF and how, shows how far that is, and stays open on a problem. */
export function ExportDialog(props: { host: Host }) {
	const [settings, setSettings] = createSignal(exportSettings({}));
	const change = (changed: Partial<ExportSettings>) => setSettings({ ...settings(), ...changed });
	return (
		<DefineDialog
			open={exporting()}
			title={t("export.title")}
			acceptLabel={t("export.accept")}
			isBusy={progress() !== null}
			onOpen={() => setSettings(exportSettings({}))}
			onAccept={() => void acceptExport(props.host, settings())}
			onClose={cancelExport}
		>
			<label class="field">
				{t("save-as.name")}
				<input
					type="text"
					autocomplete="off"
					autofocus
					value={settings().name}
					onFocus={(event) => event.currentTarget.select()}
					onInput={(event) => change({ name: event.currentTarget.value })}
				/>
			</label>
			<div class="export-dialog__groups">
				<RangeChoices settings={settings()} onChange={change} />
				<PageOptions settings={settings()} onChange={change} />
			</div>
			<IncludedParts settings={settings()} onChange={change} />
			<Show when={progress()}>
				{(drawn) => (
					<label class="export-dialog__progress">
						{t("export.progress", { done: drawn().done, count: drawn().count })}
						<progress value={drawn().done} max={drawn().count} />
					</label>
				)}
			</Show>
		</DefineDialog>
	);
}
