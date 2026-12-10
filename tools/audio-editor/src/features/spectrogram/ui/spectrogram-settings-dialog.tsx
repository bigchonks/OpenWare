import type { AudioSpectrogramSettings } from "@openware/tool-sdk/headless";
import { createSignal, createUniqueId, For, onMount, Show } from "solid-js";
import { createStore } from "solid-js/store";
import { interfaceSession } from "../../../model/command.ts";
import { project, type Track } from "../../../model/project.ts";
import {
	ALGORITHMS,
	type Options,
	PADDINGS,
	SCALES,
	SCHEMES,
	SPECTROGRAM_DEFAULTS,
	spectrogramOf,
	WINDOW_SIZES,
	WINDOW_TYPES,
} from "../../../model/spectrogram.ts";
import { CancelOk } from "../../../shared/ui/cancel-ok.tsx";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { t, translate } from "../../../text.ts";
import { setSettingsFor, settingsFor } from "../state.ts";
import "./spectrogram-settings-dialog.css";

type Key = keyof AudioSpectrogramSettings;
const numbered = (values: number[]): Options => values.map((n) => [String(n), String(n)]);
/** `options` with each label in the shown language. */
const translated = (options: Options): Options =>
	options.map(([value, label]) => [value, translate(label)]);
/** The dialog's fields in order: each setting, its label and, for a combobox, its options. */
const FIELDS: [Key, string, Options?][] = [
	["scale", "Scale", SCALES],
	["minFrequency", "Min Frequency (Hz)"],
	["maxFrequency", "Max Frequency (Hz)"],
	["gain", "Gain (dB)"],
	["range", "Range (dB)"],
	["highBoost", "High boost (dB/dec)"],
	["scheme", "Scheme", SCHEMES],
	["algorithm", "Algorithm", ALGORITHMS],
	["windowSize", "Window size", numbered(WINDOW_SIZES)],
	["windowType", "Window type", WINDOW_TYPES],
	["zeroPaddingFactor", "Zero padding factor", numbered(PADDINGS)],
];

/** One setting's field: a combobox of its options, or a spinbutton for a number. */
function SettingField(props: {
	field: (typeof FIELDS)[number];
	value: string | number;
	onChange: (value: string) => void;
}) {
	const [, label, options] = props.field;
	return (
		<Show
			when={options}
			fallback={
				<label class="field">
					{translate(label)}
					<input
						type="number"
						value={props.value}
						onInput={(event) => props.onChange(event.currentTarget.value)}
					/>
				</label>
			}
		>
			{(choices) => (
				<ChoiceField
					label={translate(label)}
					options={translated(choices())}
					value={String(props.value)}
					onChange={props.onChange}
				/>
			)}
		</Show>
	);
}

/** Spectrogram Settings for `track`: OK applies them, or shows why they cannot be, and Cancel or Escape drops them. */
function SettingsWindow(props: { track: Track }) {
	const heading = createUniqueId();
	const [draft, setDraft] = createStore({ ...spectrogramOf(props.track) });
	const [problem, setProblem] = createSignal("");
	let dialog!: HTMLDialogElement;
	onMount(() => dialog.showModal());
	const close = () => dialog.close();
	const change = (key: Key, value: string) =>
		setDraft(key, typeof SPECTROGRAM_DEFAULTS[key] === "number" ? Number(value) : value);
	const apply = () => {
		const track = project.tracks.findIndex(({ id }) => id === props.track.id);
		interfaceSession()
			.run("track.spectrogram-settings", { ...draft, track })
			.then(close)
			.catch((error: Error) => setProblem(error.message));
	};
	return (
		<dialog ref={dialog} aria-labelledby={heading} onClose={() => setSettingsFor(undefined)}>
			<div class="spectrogram-settings">
				<h2 id={heading}>{t("Spectrogram Settings")}</h2>
				<div class="spectrogram-settings__fields">
					<For each={FIELDS}>
						{(field) => (
							<SettingField
								field={field}
								value={draft[field[0]]}
								onChange={(value) => change(field[0], value)}
							/>
						)}
					</For>
				</div>
				<footer class="spectrogram-settings__actions">
					<Show when={problem()}>
						<p class="notice notice--danger" role="alert">
							{translate(problem())}
						</p>
					</Show>
					<CancelOk onCancel={close} onOk={apply} />
				</footer>
			</div>
		</dialog>
	);
}

/** The Spectrogram Settings dialog of the track whose Track menu opened it, while it is open. */
export function SpectrogramSettingsDialog() {
	return <Show when={settingsFor()}>{(track) => <SettingsWindow track={track()} />}</Show>;
}
