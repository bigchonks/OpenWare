import { createEffect, createSignal, Show, untrack } from "solid-js";
import { slides } from "../../../model/document.ts";
import { HANDOUT_COUNTS } from "../../../model/pdf-slide-sheets.ts";
import { PDF_CONTENTS } from "../../../model/write-pdf.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { RadioGroup } from "../../../shared/ui/radio-group.tsx";
import { t } from "../../../text.ts";
import {
	cancelExportPdf,
	type ExportHost,
	type ExportSettings,
	exportProblem,
	exportProgress,
	exportSettings,
	isExportOpen,
	RANGES,
	submitExportPdf,
} from "../state.ts";
import "./export-pdf-dialog.css";

/** The fewest slides on a handout's page that run in an order to choose. */
const LEAST_ORDERED = 4;

/** What a group of fields shows, and how it changes some of it. */
interface FieldsProps {
	readonly settings: ExportSettings;
	readonly onChange: (changed: Partial<ExportSettings>) => void;
}

/** Which slides to export. Typing a first or last slide chooses them. */
function RangeFields(props: FieldsProps) {
	const end = (name: "from" | "to") => (
		<NumberField
			label={t(`export-pdf.${name}`)}
			value={Number.isNaN(props.settings[name]) ? null : props.settings[name]}
			least={1}
			most={slides().length}
			step={1}
			onChange={(typed = Number.NaN) => props.onChange({ range: "slides", [name]: typed })}
		/>
	);
	return (
		<RadioGroup
			label={t("export-pdf.range")}
			value={props.settings.range}
			choices={RANGES.map((value) => ({ value, label: t(`export-pdf.range-${value}`) }))}
			onChange={(range) => props.onChange({ range })}
		>
			<div class="export-pdf-dialog__ends">
				{end("from")}
				{end("to")}
			</div>
		</RadioGroup>
	);
}

/** What the pages hold, and how handouts lay the slides out. */
function LayoutFields(props: FieldsProps) {
	const isHandout = () => props.settings.what === "handouts";
	return (
		<>
			<div class="export-pdf-dialog__pair">
				<ChoiceField
					label={t("export-pdf.what")}
					value={props.settings.what}
					choices={PDF_CONTENTS.map((value) => ({ value, label: t(`export-pdf.what-${value}`) }))}
					onChange={(what) => props.onChange({ what })}
				/>
				<ChoiceField
					label={t("export-pdf.per-page")}
					value={String(props.settings.perPage)}
					choices={HANDOUT_COUNTS.map((count) => ({ value: String(count), label: String(count) }))}
					disabled={!isHandout()}
					onChange={(chosen) =>
						props.onChange({
							perPage: HANDOUT_COUNTS.find((count) => String(count) === chosen) ?? 6,
						})
					}
				/>
			</div>
			<RadioGroup
				label={t("export-pdf.order")}
				value={props.settings.order}
				choices={[
					{ value: "horizontal", label: t("export-pdf.order-horizontal") },
					{ value: "vertical", label: t("export-pdf.order-vertical") },
				]}
				disabled={!isHandout() || props.settings.perPage < LEAST_ORDERED}
				onChange={(order) => props.onChange({ order })}
			/>
		</>
	);
}

/** What else the PDF holds, each a checkbox. */
function InclusionFields(props: FieldsProps) {
	const box = (name: "frame" | "hidden" | "comments" | "properties" | "tags") => (
		<label class="export-pdf-dialog__check">
			<input
				type="checkbox"
				checked={props.settings[name]}
				disabled={name === "hidden" && !slides().some(({ hidden }) => hidden)}
				onChange={(event) => props.onChange({ [name]: event.currentTarget.checked })}
			/>
			{t(`export-pdf.${name}`)}
		</label>
	);
	return (
		<div class="export-pdf-dialog__checks">
			{box("frame")}
			{box("hidden")}
			{box("comments")}
			{box("properties")}
			{box("tags")}
		</div>
	);
}

/** How far the export is, while it runs. */
function Progress() {
	return (
		<Show when={exportProgress()}>
			{(progress) => (
				<label class="export-pdf-dialog__progress">
					{t("export-pdf.progress")}
					<progress max={progress().total} value={progress().drawn} />
				</label>
			)}
		</Show>
	);
}

/** The dialog's settings, which start as the open presentation gives them. */
function ExportFields(props: { host: ExportHost }) {
	const [settings, setSettings] = createSignal(untrack(exportSettings));
	const change = (changed: Partial<ExportSettings>) =>
		setSettings((before) => ({ ...before, ...changed }));
	const isExporting = () => exportProgress() !== null;
	const accept = () => {
		if (!isExporting()) void submitExportPdf(props.host, settings());
	};
	let cancel: HTMLButtonElement | undefined;
	createEffect(() => {
		// The fields give the focus up while they are disabled.
		if (isExporting()) cancel?.focus();
	});
	return (
		<div class="export-pdf-dialog__settings" role="none" onKeyDown={acceptOnEnter(accept)}>
			<fieldset class="export-pdf-dialog__fields" disabled={isExporting()}>
				<label class="field">
					{t("export-pdf.name")}
					<input
						type="text"
						autocomplete="off"
						value={settings().name}
						onInput={(event) => change({ name: event.currentTarget.value })}
					/>
				</label>
				<RangeFields settings={settings()} onChange={change} />
				<LayoutFields settings={settings()} onChange={change} />
				<InclusionFields settings={settings()} onChange={change} />
			</fieldset>
			<Progress />
			<DialogProblem text={exportProblem()} />
			<DialogButtons>
				<button type="button" class="primary" disabled={isExporting()} onClick={accept}>
					{t("export-pdf.export")}
				</button>
				<button ref={cancel} type="button" onClick={cancelExportPdf}>
					{t("dialog.cancel")}
				</button>
			</DialogButtons>
		</div>
	);
}

/** Asks what of the presentation to save as a PDF, and how. `onClosed` puts the focus back where it was. */
export function ExportPdfDialog(props: { host: ExportHost; onClosed: () => void }) {
	return (
		<ModalDialog
			title={t("export-pdf.title")}
			class="export-pdf-dialog"
			isOpen={isExportOpen()}
			firstField="input[type='text']"
			onCancel={cancelExportPdf}
			onClosed={props.onClosed}
		>
			<ExportFields host={props.host} />
		</ModalDialog>
	);
}
