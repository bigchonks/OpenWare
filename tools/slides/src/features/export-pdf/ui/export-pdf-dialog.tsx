import { createSignal, untrack } from "solid-js";
import { slides } from "../../../model/document.ts";
import { SHEET_CONTENTS } from "../../../model/sheets.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { HandoutCountField } from "../../../shared/ui/handout-count-field.tsx";
import { HandoutOrder } from "../../../shared/ui/handout-order.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { PdfDialogFoot } from "../../../shared/ui/pdf-dialog-foot.tsx";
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
	return (
		<>
			<div class="export-pdf-dialog__pair">
				<ChoiceField
					label={t("export-pdf.what")}
					value={props.settings.what}
					choices={SHEET_CONTENTS.map((value) => ({ value, label: t(`export-pdf.what-${value}`) }))}
					onChange={(what) => props.onChange({ what })}
				/>
				<HandoutCountField
					value={props.settings.perPage}
					disabled={props.settings.what !== "handouts"}
					onChange={(perPage) => props.onChange({ perPage })}
				/>
			</div>
			<HandoutOrder settings={props.settings} onChange={(order) => props.onChange({ order })} />
		</>
	);
}

/** What else the PDF holds, each a checkbox. */
function InclusionFields(props: FieldsProps) {
	const box = (name: "frame" | "hidden" | "comments" | "properties" | "tags") => (
		<CheckField
			label={t(`export-pdf.${name}`)}
			checked={props.settings[name]}
			disabled={name === "hidden" && !slides().some(({ hidden }) => hidden)}
			onChange={(checked) => props.onChange({ [name]: checked })}
		/>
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

/** The dialog's settings, which start as the open presentation gives them. */
function ExportFields(props: { host: ExportHost }) {
	const [settings, setSettings] = createSignal(untrack(exportSettings));
	const change = (changed: Partial<ExportSettings>) =>
		setSettings((before) => ({ ...before, ...changed }));
	const isExporting = () => exportProgress() !== null;
	const accept = () => {
		if (!isExporting()) void submitExportPdf(props.host, settings());
	};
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
			<PdfDialogFoot
				progress={t("export-pdf.progress")}
				problem={exportProblem()}
				accept={{ label: t("export-pdf.export"), run: accept }}
				onCancel={cancelExportPdf}
			/>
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
