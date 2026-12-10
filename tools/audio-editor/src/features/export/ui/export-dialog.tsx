import type { Openware } from "@openware/tool-sdk";
import { createSignal, For, type JSX, onMount, Show } from "solid-js";
import { createStore, type SetStoreFunction } from "solid-js/store";
import { interfaceSession } from "../../../model/command.ts";
import { fileType } from "../../../shared/file-type.ts";
import { t, translate } from "../../../text.ts";
import { replaceExtension } from "../logic/replace-extension.ts";
import {
	canExportSelection,
	type ExportSettings,
	exportDefaults,
	exportOpen,
	setExportOpen,
} from "../state.ts";
import "./export-dialog.css";

/** The rates of the track Rate menu, with 32000 Hz. */
const RATES = [
	8000, 11025, 16000, 22050, 32000, 44100, 48000, 88200, 96000, 176400, 192000, 352800, 384000,
];

/** The settings and the setter the dialog's sections share. */
interface Form {
	settings: ExportSettings;
	set: SetStoreFunction<ExportSettings>;
}

/** The settings the format's controls show, and the way to change them, which renames the file for a new format. */
export interface FormatForm {
	settings: ExportSettings;
	change: (patch: Partial<ExportSettings>) => void;
}

/** Draws the Format combobox and the chosen format's options. */
type FormatControls = (form: FormatForm) => JSX.Element;

function radio(label: string, checked: boolean, choose: () => void, disabled = false) {
	return (
		<label class="export-dialog__choice">
			<input type="radio" checked={checked} disabled={disabled} onChange={choose} />
			{label}
		</label>
	);
}

/** The file name, the format and its options, the channels and the sample rate. */
function fileSection(form: Form, formats: FormatControls) {
	const { settings, set } = form;
	const change = (patch: Partial<ExportSettings>) => {
		if (patch.format !== undefined)
			set("name", replaceExtension(settings.name, settings.format, patch.format));
		set(patch);
	};
	return (
		<>
			<label class="field">
				{t("File name")}
				<input
					aria-label={t("File name")}
					value={settings.name}
					spellcheck={false}
					onInput={(event) => set("name", event.currentTarget.value)}
				/>
			</label>
			{formats({ settings, change })}
			<fieldset class="export-dialog__group">
				<legend>{t("Channels")}</legend>
				{radio(t("Mono"), settings.channels === 1, () => set("channels", 1))}
				{radio(t("Stereo"), settings.channels === 2, () => set("channels", 2))}
			</fieldset>
			<label class="field">
				{t("Sample rate")}
				<select
					aria-label={t("Sample rate")}
					onChange={(event) => set("rate", Number(event.currentTarget.value))}
				>
					<For each={RATES}>
						{(rate) => (
							<option value={rate} selected={rate === settings.rate}>
								{t("{rate} Hz", { rate })}
							</option>
						)}
					</For>
				</select>
			</label>
		</>
	);
}

/** The export range and whether to trim the blank space before the first clip. */
function rangeSection(form: Form) {
	const { settings, set } = form;
	return (
		<>
			<fieldset class="export-dialog__group">
				<legend>{t("Export range")}</legend>
				{radio(t("Entire project"), settings.range === "project", () => set("range", "project"))}
				{radio(
					t("Current selection"),
					settings.range === "selection",
					() => set("range", "selection"),
					!canExportSelection(),
				)}
				{radio(t("Multiple files"), settings.range === "multiple", () => set("range", "multiple"))}
			</fieldset>
			<label class="export-dialog__choice">
				<input
					type="checkbox"
					checked={settings.trimBlank}
					disabled={settings.range !== "project"}
					onChange={(event) => set("trimBlank", event.currentTarget.checked)}
				/>
				{t("Trim blank space before first clip")}
			</label>
		</>
	);
}

/** For Multiple files: what to split at, file naming, numbering prefix, and whether audio before the first label gets a file. */
function multipleSection(form: Form) {
	const { settings, set } = form;
	const naming = (label: string, value: ExportSettings["naming"]) =>
		radio(label, settings.naming === value, () => set("naming", value));
	return (
		<>
			<fieldset class="export-dialog__group">
				<legend>{t("Split files based on")}</legend>
				{radio(t("Labels"), settings.split === "labels", () => set("split", "labels"))}
				{radio(t("Tracks"), settings.split === "tracks", () => set("split", "tracks"))}
			</fieldset>
			<label class="export-dialog__choice">
				<input
					type="checkbox"
					checked={settings.includeAudioBeforeFirstLabel}
					disabled={settings.split !== "labels"}
					onChange={(event) => set("includeAudioBeforeFirstLabel", event.currentTarget.checked)}
				/>
				{t("Include audio before first label")}
			</label>
			<fieldset class="export-dialog__group">
				<legend>{t("Name files")}</legend>
				{naming(t("Using label/track name"), "name")}
				{naming(t("Numbering before label/track name"), "number-before")}
				{naming(t("Numbering after file name prefix"), "number-after")}
			</fieldset>
			<label class="field">
				{t("File name prefix")}
				<input
					value={settings.fileNamePrefix}
					disabled={settings.naming !== "number-after"}
					onInput={(event) => set("fileNamePrefix", event.currentTarget.value)}
				/>
			</label>
		</>
	);
}

/** Saves what the settings ask for as `name`: a file of the chosen format, or a ZIP of them for Multiple files. */
async function saveExport(
	openware: Openware,
	settings: ExportSettings,
	name: string,
): Promise<void> {
	const multiple = settings.range === "multiple";
	const { split, ...single } = settings;
	const file = await interfaceSession().save({ ...single, name, ...(multiple && { split }) });
	await openware.files.save({ name: file.name, data: file.bytes, type: fileType(file.name) });
}

/** What the dialog needs from the frame: Openware to save to, the format controls, and how Edit Metadata opens the tags. */
interface ExportProps {
	openware: Openware;
	formats: FormatControls;
	onEditMetadata: () => void;
}

function ExportForm(props: ExportProps & { chosen: Partial<ExportSettings> }) {
	const initial = { ...exportDefaults(props.chosen.format), ...props.chosen };
	const [settings, set] = createStore(initial);
	const [problem, setProblem] = createSignal("");
	let dialog!: HTMLDialogElement;
	onMount(() => dialog.showModal());
	const save = async () => {
		const name = settings.name.trim() || initial.name;
		try {
			await saveExport(props.openware, settings, name);
			dialog.close();
		} catch (error) {
			setProblem(
				error instanceof Error
					? translate(error.message)
					: t("{name} could not be saved.", { name }),
			);
		}
	};
	return (
		<dialog
			ref={dialog}
			aria-labelledby="export-audio-heading"
			onClose={() => setExportOpen(undefined)}
		>
			<div class="export-dialog">
				<h2 id="export-audio-heading">{t("Export Audio")}</h2>
				<Show when={problem() !== ""}>
					<p class="notice notice--danger" role="alert">
						{problem()}
					</p>
				</Show>
				{fileSection({ settings, set }, props.formats)}
				{rangeSection({ settings, set })}
				<Show when={settings.range === "multiple"}>{multipleSection({ settings, set })}</Show>
				<div class="export-dialog__actions">
					<button type="button" class="export-dialog__metadata" onClick={props.onEditMetadata}>
						{t("Edit Metadata")}
					</button>
					<button type="button" onClick={() => dialog.close()}>
						{t("Cancel")}
					</button>
					<button type="button" class="primary" onClick={() => void save()}>
						{t("Export")}
					</button>
				</div>
			</div>
		</dialog>
	);
}

/** The Export Audio dialog, open while File > Export Audio has opened it, with the format controls `formats` draws and an Edit Metadata button. */
export function ExportDialog(props: ExportProps) {
	return <Show when={exportOpen()}>{(chosen) => <ExportForm {...props} chosen={chosen()} />}</Show>;
}
