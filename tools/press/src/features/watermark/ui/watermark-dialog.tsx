import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, createUniqueId, type JSX } from "solid-js";
import { AUTOMATIC } from "../../../model/box-elements.ts";
import { allFontChoices, showFontSamples } from "../../../model/font-choices.ts";
import { ColourField } from "../../../shared/ui/colour-field.tsx";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { SettingBox } from "../../../shared/ui/setting-box.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import {
	acceptWatermark,
	askPicture,
	closeWatermark,
	currentTitle,
	isWatermarking,
	KINDS,
	LAYOUTS,
	listedSizes,
	openedWatermark,
	SCALES,
	type WatermarkSettings,
} from "../state.ts";
import "./watermark-dialog.css";

/** The words that the dialog offers. */
const WORDS = [
	...(["ASAP", "CONFIDENTIAL", "COPY", "DO NOT COPY", "DRAFT"] as const),
	...(["ORIGINAL", "PERSONAL", "SAMPLE", "TOP SECRET", "URGENT"] as const),
];

interface SettingsProps {
	readonly settings: WatermarkSettings;
	readonly onChange: (changed: Partial<WatermarkSettings>) => void;
}

/** One kind of watermark: its radio button, then its settings, which are disabled while another kind is chosen. */
function KindSettings(
	props: SettingsProps & {
		/** The name that the radio buttons of all kinds share. */
		group: string;
		kind: WatermarkSettings["kind"];
		children?: JSX.Element;
	},
) {
	const isChosen = () => props.settings.kind === props.kind;
	return (
		<div class="watermark-dialog__kind">
			<label>
				<input
					type="radio"
					name={props.group}
					checked={isChosen()}
					onChange={() => props.onChange({ kind: props.kind })}
				/>
				{t(`watermark.kind-${props.kind}`)}
			</label>
			<fieldset disabled={!isChosen()} aria-label={t(`watermark.kind-${props.kind}`)}>
				{props.children}
			</fieldset>
		</div>
	);
}

/** Which picture, how large and how pale. */
function PictureSettings(props: SettingsProps & { title: string; onSelect: () => void }) {
	return (
		<>
			<div class="watermark-dialog__picture">
				<button type="button" onClick={() => props.onSelect()}>
					{t("watermark.select-picture")}
				</button>
				<p>{props.title || t("watermark.no-picture")}</p>
			</div>
			<ListSetting
				label={t("watermark.scale")}
				choices={SCALES}
				chosen={props.settings.scale}
				nameOf={(scale) => (scale === "Auto" ? t("watermark.auto") : scale)}
				onChoose={(scale) => props.onChange({ scale })}
			/>
			<TickBox
				label={t("watermark.washout")}
				checked={props.settings.washout}
				onChange={(washout) => props.onChange({ washout })}
			/>
		</>
	);
}

/** Which words, in which font, size and colour, and how they lie on the page. */
function TextSettings(props: SettingsProps) {
	const isOff = () => props.settings.kind !== "Text watermark";
	const words = () => {
		const texts = WORDS.map((word) => t(`watermark.text-${word}`));
		return [{ label: "", choices: texts.map((text) => ({ value: text, label: text })) }];
	};
	return (
		<>
			<SettingBox
				label={t("watermark.text")}
				value={props.settings.text}
				groups={words()}
				disabled={isOff()}
				onChoose={(text) => props.onChange({ text })}
			/>
			<SettingBox
				label={t("font.font")}
				value={props.settings.font}
				groups={[{ label: "", choices: allFontChoices() }]}
				completes={true}
				disabled={isOff()}
				onOpen={() => void showFontSamples()}
				onChoose={(font) => props.onChange({ font })}
			/>
			<ListSetting
				label={t("watermark.size")}
				choices={listedSizes(props.settings)}
				chosen={props.settings.size}
				nameOf={(size) => (size === "Auto" ? t("watermark.auto") : size)}
				onChoose={(size) => props.onChange({ size })}
			/>
			<div class="watermark-dialog__colour">
				<ColourField
					label={t("font.colour")}
					colour={props.settings.colour}
					first={AUTOMATIC}
					disabled={isOff()}
					onChoose={(colour) => props.onChange({ colour })}
				/>
			</div>
			<RadioChoices
				label={t("watermark.layout")}
				choices={LAYOUTS.map((layout) => [layout, t(`watermark.layout-${layout}`)])}
				chosen={props.settings.layout}
				hasHeading={true}
				disabled={isOff()}
				onChoose={(layout) => props.onChange({ layout })}
			/>
			<TickBox
				label={t("watermark.semitransparent")}
				checked={props.settings.semitransparent}
				onChange={(semitransparent) => props.onChange({ semitransparent })}
			/>
		</>
	);
}

/** Asks for the watermark of the selected sections. Apply sets it and leaves the dialog open, as a problem with it does. */
export function WatermarkDialog(props: { openware: Openware; session: HeadlessSession }) {
	const [settings, setSettings] = createSignal<WatermarkSettings>(openedWatermark());
	const [file, setFile] = createSignal<HeadlessFile>();
	const group = createUniqueId();
	const change = (changed: Partial<WatermarkSettings>) =>
		setSettings({ ...settings(), ...changed });
	const fill = () => {
		setSettings(openedWatermark());
		setFile(undefined);
	};
	const select = async () => setFile((await askPicture(props.openware)) ?? file());
	const accept = (onDone: () => void) =>
		void acceptWatermark(props.session, settings(), file(), onDone);
	const [none, picture, text] = KINDS;
	const shared = { group, onChange: change };
	return (
		<DefineDialog
			open={isWatermarking()}
			title={t("watermark.title")}
			others={
				<button type="button" onClick={() => accept(() => undefined)}>
					{t("watermark.apply")}
				</button>
			}
			onOpen={fill}
			onAccept={() => accept(closeWatermark)}
			onClose={closeWatermark}
		>
			<KindSettings {...shared} settings={settings()} kind={none} />
			<KindSettings {...shared} settings={settings()} kind={picture}>
				<PictureSettings
					settings={settings()}
					title={file()?.name ?? currentTitle()}
					onChange={change}
					onSelect={() => void select()}
				/>
			</KindSettings>
			<KindSettings {...shared} settings={settings()} kind={text}>
				<TextSettings settings={settings()} onChange={change} />
			</KindSettings>
		</DefineDialog>
	);
}
