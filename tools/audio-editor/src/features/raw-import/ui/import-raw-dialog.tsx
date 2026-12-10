import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { createSignal, createUniqueId, onMount, Show } from "solid-js";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { t } from "../../../text.ts";
import {
	BYTE_ORDERS,
	ENCODINGS,
	importWith,
	MAX_CHANNELS,
	type RawSettings,
	rawImport,
	setRawImport,
} from "../state.ts";
import "./import-raw-dialog.css";

/** A Channels option's label: 1 Channel (Mono), 2 Channels (Stereo), then 3 to 16 Channels. */
function channelsLabel(count: number): string {
	if (count === 1) return t("1 Channel (Mono)");
	if (count === 2) return t("2 Channels (Stereo)");
	return t("{count} Channels", { count });
}

/** The Channels options, in the shown language. */
const channels = (): [string, string][] =>
	Array.from({ length: MAX_CHANNELS }, (_, i) => [String(i + 1), channelsLabel(i + 1)]);

/** A spinbutton labelled `label` holding a number from `min` up to `max`. */
function NumberField(props: {
	label: string;
	value: number;
	min: number;
	max?: number;
	onChange: (value: number) => void;
}) {
	return (
		<label class="raw-import__number">
			{props.label}
			<input
				type="number"
				min={props.min}
				max={props.max}
				value={props.value}
				onChange={(event) => props.onChange(Number(event.currentTarget.value))}
			/>
		</label>
	);
}

/** The dialog's fields over `settings`, each change kept in it. */
function RawForm(props: {
	settings: () => RawSettings;
	change: (changes: Partial<RawSettings>) => void;
}) {
	return (
		<div class="raw-import__fields">
			<ChoiceField
				label={t("Encoding")}
				options={ENCODINGS}
				value={props.settings().encoding}
				onChange={(encoding) => props.change({ encoding: encoding as RawSettings["encoding"] })}
			/>
			<ChoiceField
				label={t("Byte order")}
				options={BYTE_ORDERS}
				value={props.settings().byteOrder}
				onChange={(byteOrder) => props.change({ byteOrder })}
			/>
			<ChoiceField
				label={t("Channels")}
				options={channels()}
				value={String(props.settings().channels)}
				onChange={(channels) => props.change({ channels: Number(channels) })}
			/>
			<NumberField
				label={t("Start offset (bytes)")}
				value={props.settings().startOffset}
				min={0}
				onChange={(startOffset) => props.change({ startOffset })}
			/>
			<NumberField
				label={t("Amount to import (%)")}
				value={props.settings().amountToImport}
				min={0}
				max={100}
				onChange={(amountToImport) => props.change({ amountToImport })}
			/>
			<NumberField
				label={t("Sample rate (Hz)")}
				value={props.settings().sampleRate}
				min={1}
				onChange={(sampleRate) => props.change({ sampleRate })}
			/>
		</div>
	);
}

/** The open dialog over `files`, opening with the guessed `settings`. */
function RawWindow(props: { files: HeadlessFile[]; settings: RawSettings }) {
	const heading = createUniqueId();
	const [settings, setSettings] = createSignal(props.settings);
	let dialog!: HTMLDialogElement;
	onMount(() => dialog.showModal());
	const change = (changes: Partial<RawSettings>) => setSettings({ ...settings(), ...changes });
	const submit = () => {
		importWith(props.files, settings());
		dialog.close();
	};
	return (
		<dialog ref={dialog} aria-labelledby={heading} onClose={() => setRawImport(undefined)}>
			<section class="raw-import">
				<h2 id={heading}>{t("Import Raw Data")}</h2>
				<RawForm settings={settings} change={change} />
				<div class="raw-import__actions">
					<button type="button" onClick={() => dialog.close()}>
						{t("Cancel")}
					</button>
					<button type="button" class="primary" onClick={submit}>
						{t("Import")}
					</button>
				</div>
			</section>
		</dialog>
	);
}

/** The Import Raw Data dialog, while File > Import > Raw Data has files for it: Encoding, Byte order, Channels, Start offset, Amount and Sample rate, then Import. */
export function ImportRawDialog() {
	return (
		<Show when={rawImport()}>
			{(open) => <RawWindow files={open().files} settings={open().settings} />}
		</Show>
	);
}
