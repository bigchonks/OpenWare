import { createSignal, Match, Show, Switch } from "solid-js";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { t } from "../../../text.ts";
import {
	type FormatSettings,
	HEADERS,
	MP3_BITRATES,
	MP3_PRESETS,
	OPUS_BITRATES,
} from "../state.ts";
import "./format-options.css";

/** The Format combobox's choices; Other uncompressed files takes its format from the Header. */
const FORMATS: [string, string][] = [
	["wav", "WAV (Microsoft)"],
	["other", "Other uncompressed files"],
	["mp3", "MP3 Files"],
	["ogg", "Ogg Vorbis Files"],
	["opus", "Opus Files"],
	["flac", "FLAC Files"],
];

/** Each encoding's name, in the shown language. */
const encodingNames = (): Record<string, string> => ({
	pcm16: t("Signed 16-bit PCM"),
	pcm24: t("Signed 24-bit PCM"),
	pcm32: t("Signed 32-bit PCM"),
	pcm8: t("Signed 8-bit PCM"),
	pcm8u: t("Unsigned 8-bit PCM"),
	float32: t("32-bit float"),
	float64: t("64-bit float"),
	ulaw: t("U-Law"),
	alaw: t("A-Law"),
});

const BIT_RATE_MODES: [string, string][] = [
	["preset", "Preset"],
	["variable", "Variable"],
	["average", "Average"],
	["constant", "Constant"],
];

const PRESET_NAMES: Record<string, string> = {
	insane: "Insane, 320 kbps",
	extreme: "Extreme, 220-260 kbps",
	standard: "Standard, 170-210 kbps",
	medium: "Medium, 145-185 kbps",
};

/** The typical bit rates of MP3's Variable levels, 0 (best) to 9. */
const VARIABLE_RATES = [
	"220-260",
	"200-250",
	"170-210",
	"155-195",
	"145-185",
	"110-150",
	"95-135",
	"80-120",
	"65-105",
	"45-85",
];

/** A Variable level's choice, such as 2, 170-210 kbps; the best and the smallest say so. */
function variableLevel(rates: string, level: number): string {
	const values = { level, rates };
	if (level === 0) return t("{level}, {rates} kbps (Best Quality)", values);
	if (level === 9) return t("{level}, {rates} kbps (Smaller files)", values);
	return t("{level}, {rates} kbps", values);
}

/** A FLAC Level's choice: its number, the fastest and the best saying so. */
function flacLevel(level: number): string {
	if (level === 0) return t("0 (fastest)");
	if (level === 8) return t("8 (best)");
	return String(level);
}

const flacLevels = (): [string, string][] =>
	Array.from({ length: 9 }, (_, level) => [String(level), flacLevel(level)]);

const kbps = (rates: readonly number[]): [string, string][] =>
	rates.map((rate) => [String(rate), t("{rate} kbps", { rate })]);

/** The format settings the dialog shows and the way to change them. */
interface Props {
	settings: FormatSettings;
	change: (patch: Partial<FormatSettings>) => void;
}

/** The bit rate a format starts with: the one chosen when the format offers it, else 128 kbps. */
function bitrateFor(format: string, bitrate: number): Partial<FormatSettings> {
	const offered = { mp3: MP3_BITRATES, opus: OPUS_BITRATES }[format];
	return offered === undefined || offered.includes(bitrate) ? {} : { bitrate: 128 };
}

/** The header's encodings, keeping the chosen one when the header holds it. */
function encodingFor(format: string, encoding: string): Partial<FormatSettings> {
	const encodings = HEADERS[format]?.encodings;
	if (encodings === undefined || encodings.includes(encoding as never)) return {};
	return { encoding: encodings[0] ?? "pcm16" };
}

/** The Header, for Other uncompressed files, and the Encoding of the uncompressed formats. */
function UncompressedOptions(props: Props & { other: boolean }) {
	const encodings = () =>
		(HEADERS[props.settings.format]?.encodings ?? []).map((encoding): [string, string] => [
			encoding,
			encodingNames()[encoding] ?? encoding,
		]);
	const headers = Object.entries(HEADERS).map(([format, header]): [string, string] => [
		format,
		header.name,
	]);
	return (
		<>
			<Show when={props.other}>
				<ChoiceField
					label={t("Header")}
					options={headers}
					value={props.settings.format}
					onChange={(format) =>
						props.change({ format, ...encodingFor(format, props.settings.encoding) })
					}
				/>
			</Show>
			<ChoiceField
				label={t("Encoding")}
				options={encodings()}
				value={props.settings.encoding}
				onChange={(encoding) => props.change({ encoding })}
			/>
		</>
	);
}

/** An MP3 bit rate mode's Quality choices, the one chosen in `settings`, and the change choosing `value` makes. */
interface Mp3Quality {
	options: () => [string, string][];
	chosen: (settings: FormatSettings) => string;
	patch: (value: string) => Partial<FormatSettings>;
	/** What choosing the mode sets. */
	start: Partial<FormatSettings>;
}

const BY_BIT_RATE: Mp3Quality = {
	options: () => kbps(MP3_BITRATES),
	chosen: (settings) => String(settings.bitrate),
	patch: (value) => ({ bitrate: Number(value) }),
	start: { bitrate: 128 },
};

/** The Quality of each bit rate mode: preset names, Variable levels, or bit rates for Average and Constant. */
const MP3_QUALITIES: Record<string, Mp3Quality> = {
	preset: {
		options: () => MP3_PRESETS.map((name) => [name, PRESET_NAMES[name] ?? name]),
		chosen: (settings) => String(settings.quality ?? "standard"),
		patch: (value) => ({ quality: value }),
		start: { quality: "standard" },
	},
	variable: {
		options: () =>
			VARIABLE_RATES.map((rates, level) => [String(level), variableLevel(rates, level)]),
		chosen: (settings) => String(settings.quality ?? 2),
		patch: (value) => ({ quality: Number(value) }),
		start: { quality: 2 },
	},
	average: BY_BIT_RATE,
	constant: BY_BIT_RATE,
};

/** MP3's Bit Rate Mode and its Quality. */
function Mp3Options(props: Props) {
	const quality = () => MP3_QUALITIES[props.settings.bitrateMode] ?? BY_BIT_RATE;
	return (
		<>
			<ChoiceField
				label={t("Bit Rate Mode")}
				options={BIT_RATE_MODES}
				value={props.settings.bitrateMode}
				onChange={(bitrateMode) =>
					props.change({ bitrateMode, ...(MP3_QUALITIES[bitrateMode] ?? BY_BIT_RATE).start })
				}
			/>
			<ChoiceField
				label={t("Quality")}
				options={quality().options()}
				value={quality().chosen(props.settings)}
				onChange={(value) => props.change(quality().patch(value))}
			/>
		</>
	);
}

/** Ogg Vorbis's Quality slider, 0 to 10, with the value beside it. */
function VorbisOptions(props: Props) {
	const quality = () => Number(props.settings.quality ?? 5);
	return (
		<div class="format-options__slider">
			<label class="field">
				{t("Quality")}
				<input
					type="range"
					min="0"
					max="10"
					step="1"
					value={quality()}
					onInput={(event) => props.change({ quality: event.currentTarget.valueAsNumber })}
				/>
			</label>
			<output>{quality()}</output>
		</div>
	);
}

function FlacOptions(props: Props) {
	const depths = (): [string, string][] => [
		["16", t("{bits} bit", { bits: 16 })],
		["24", t("{bits} bit", { bits: 24 })],
	];
	return (
		<>
			<ChoiceField
				label={t("Level")}
				options={flacLevels()}
				value={String(props.settings.level)}
				onChange={(level) => props.change({ level: Number(level) })}
			/>
			<ChoiceField
				label={t("Bit Depth")}
				options={depths()}
				value={String(props.settings.bitDepth)}
				onChange={(bitDepth) => props.change({ bitDepth: Number(bitDepth) })}
			/>
		</>
	);
}

/** The Format combobox of the Export Audio dialog and the options of the chosen format. */
export function FormatOptions(props: Props) {
	const [other, setOther] = createSignal(
		!["wav", "mp3", "ogg", "opus", "flac"].includes(props.settings.format),
	);
	const chooseFormat = (value: string) => {
		setOther(value === "other");
		const format = value === "other" ? "wav" : value;
		const { encoding, bitrate } = props.settings;
		props.change({ format, ...encodingFor(format, encoding), ...bitrateFor(format, bitrate) });
	};
	const uncompressed = () => HEADERS[props.settings.format] !== undefined;
	return (
		<>
			<ChoiceField
				label={t("Format")}
				options={FORMATS}
				value={other() ? "other" : props.settings.format}
				onChange={chooseFormat}
			/>
			<Switch>
				<Match when={uncompressed()}>
					<UncompressedOptions {...props} other={other()} />
				</Match>
				<Match when={props.settings.format === "mp3"}>
					<Mp3Options {...props} />
				</Match>
				<Match when={props.settings.format === "ogg"}>
					<VorbisOptions {...props} />
				</Match>
				<Match when={props.settings.format === "opus"}>
					<ChoiceField
						label={t("Bit Rate")}
						options={kbps(OPUS_BITRATES)}
						value={String(props.settings.bitrate)}
						onChange={(bitrate) => props.change({ bitrate: Number(bitrate) })}
					/>
				</Match>
				<Match when={props.settings.format === "flac"}>
					<FlacOptions {...props} />
				</Match>
			</Switch>
		</>
	);
}
