import { createSignal, createUniqueId } from "solid-js";
import { hasSelection } from "../../../model/document.ts";
import { pdfProgress } from "../../../model/pdf-job.ts";
import { PARITIES, type PageSettings, pageSettings } from "../../../model/pdf-settings.ts";
import type { Host } from "../../../model/write-file.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { PdfProgress } from "../../../shared/ui/pdf-progress.tsx";
import { SheetSettings } from "../../../shared/ui/sheet-settings.tsx";
import { t } from "../../../text.ts";
import { acceptPrint, cancelPrint, hasMarkup, printing } from "../state.ts";
import { PrintPreview } from "./print-preview.tsx";
import "./print-dialog.css";

interface SettingsProps {
	readonly settings: PageSettings;
	readonly onChange: (changed: Partial<PageSettings>) => void;
}

/** The ranges of pages in the order that the dialog lists them. */
const RANGES = ["all", "selection", "current", "pages"] as const;

/** Which pages print: a range, or the page numbers typed. */
function PageChoices(props: SettingsProps) {
	const example = createUniqueId();
	return (
		<>
			<ListSetting
				label={t("print.range")}
				choices={RANGES}
				chosen={props.settings.range}
				nameOf={(range) => t(`print.range-${range}`)}
				isDisabled={(range) => range === "selection" && !hasSelection()}
				onChoose={(range) => props.onChange({ range })}
			/>
			<div class="print-dialog__pages">
				<label class="field">
					{t("export.pages")}
					<input
						type="text"
						autocomplete="off"
						aria-describedby={example}
						value={props.settings.pages}
						onInput={(event) =>
							props.onChange({ range: "pages", pages: event.currentTarget.value })
						}
					/>
				</label>
				<small id={example}>{t("export.pages-example")}</small>
			</div>
			<ListSetting
				label={t("print.parity")}
				choices={PARITIES}
				chosen={props.settings.parity}
				nameOf={(parity) => t(`print.parity-${parity}`)}
				onChoose={(parity) => props.onChange({ parity })}
			/>
		</>
	);
}

/** How the pages are put on sheets, and whether markup shows on them. */
function SheetChoices(props: SettingsProps) {
	return (
		<>
			<SheetSettings settings={props.settings} onChange={props.onChange} />
			<label class="print-dialog__markup">
				<input
					type="checkbox"
					checked={props.settings.markup}
					disabled={!hasMarkup()}
					onChange={(event) => props.onChange({ markup: event.currentTarget.checked })}
				/>
				{t("print.markup")}
			</label>
		</>
	);
}

/** Asks which pages to print and how, beside a preview of the sheets, and stays open on a problem. */
export function PrintDialog(props: { host: Host }) {
	const [settings, setSettings] = createSignal(pageSettings({}));
	const change = (changed: Partial<PageSettings>) => setSettings({ ...settings(), ...changed });
	return (
		<DefineDialog
			open={printing()}
			title={t("print.title")}
			acceptLabel={t("print.accept")}
			isBusy={pdfProgress() !== null}
			onOpen={() => setSettings(pageSettings({}))}
			onAccept={() => void acceptPrint(props.host, settings())}
			onClose={cancelPrint}
		>
			<div class="print-dialog__parts">
				<PrintPreview settings={settings()} />
				<div class="print-dialog__settings">
					<PageChoices settings={settings()} onChange={change} />
					<SheetChoices settings={settings()} onChange={change} />
				</div>
			</div>
			<PdfProgress label={(drawn) => t("print.progress", { ...drawn })} />
		</DefineDialog>
	);
}
