import { FONT_FAMILIES } from "@openware/typesetting";
import { createSignal, For, Show } from "solid-js";
import { FONT_SIZES } from "../../model/font-sizes.ts";
import type { LabelFormat } from "../../model/label-format.ts";
import { PICKER_COLOURS, STANDARD_COLOURS } from "../../model/text-colour.ts";
import { t } from "../../text.ts";
import { SettingDialog } from "./setting-dialog.tsx";

const FONTS = [...FONT_FAMILIES].sort((one, other) => one.localeCompare(other, "en"));
const STANDARD = Object.keys(STANDARD_COLOURS) as (keyof typeof STANDARD_COLOURS)[];

/** The font styles, by the names of their texts. */
const STYLES = {
	regular: { bold: false, italic: false },
	bold: { bold: true, italic: false },
	italic: { bold: false, italic: true },
	"bold-italic": { bold: true, italic: true },
} as const;

type StyleName = keyof typeof STYLES;

const STYLE_NAMES = Object.keys(STYLES) as StyleName[];

/** The font style that a format sets, or "" where it follows the text. */
function styleOf({ bold, italic }: LabelFormat): StyleName | "" {
	const same = (name: StyleName) => STYLES[name].bold === bold && STYLES[name].italic === italic;
	return STYLE_NAMES.find(same) ?? "";
}

/** A choice between following the text, "", and values of the label's own. */
function OwnChoice(props: {
	label: string;
	value: string;
	choices: readonly { readonly value: string; readonly label: string }[];
	onChoose: (value: string) => void;
}) {
	return (
		<label class="field">
			{props.label}
			<select value={props.value} onChange={(event) => props.onChoose(event.currentTarget.value)}>
				<option value="">{t("list-label.as-text")}</option>
				<For each={props.choices}>
					{({ value, label }) => <option value={value}>{label}</option>}
				</For>
			</select>
		</label>
	);
}

/** Asks for the font, style, size and colour of a bullet or number alone, each of which follows the text until it is set. */
export function LabelFontDialog(props: {
	open: boolean;
	/** Whether it asks for the font too, which a bullet gets with its symbol. */
	hasFonts?: boolean;
	format: LabelFormat;
	onAccept: (format: LabelFormat) => void;
	onClose: () => void;
}) {
	const [format, setFormat] = createSignal<LabelFormat>({});
	const chooseStyle = (name: string) => {
		const style = STYLES[STYLE_NAMES.find((each) => each === name) ?? "regular"];
		const own = name === "" ? { bold: undefined, italic: undefined } : style;
		setFormat({ ...format(), ...own });
	};
	const chooseSize = (size: string) =>
		setFormat({ ...format(), size: size === "" ? undefined : Number(size) });
	return (
		<SettingDialog
			open={props.open}
			title={t("list-label.font")}
			onOpen={() => setFormat(props.format)}
			onAccept={() => props.onAccept(format())}
			onClose={props.onClose}
		>
			<Show when={props.hasFonts}>
				<OwnChoice
					label={t("list-label.font-name")}
					value={format().font ?? ""}
					choices={FONTS.map((family) => ({ value: family, label: family }))}
					onChoose={(font) => setFormat({ ...format(), font: font || undefined })}
				/>
			</Show>
			<OwnChoice
				label={t("list-label.font-style")}
				value={styleOf(format())}
				choices={STYLE_NAMES.map((value) => ({ value, label: t(`list-label.${value}`) }))}
				onChoose={chooseStyle}
			/>
			<OwnChoice
				label={t("list-label.font-size")}
				value={String(format().size ?? "")}
				choices={FONT_SIZES.map((size) => ({ value: String(size), label: String(size) }))}
				onChoose={chooseSize}
			/>
			<OwnChoice
				label={t("list-label.font-colour")}
				value={format().colour ?? ""}
				choices={[
					{ value: "Automatic", label: t("colour.automatic") },
					...[...PICKER_COLOURS, ...STANDARD].map((value) => ({
						value,
						label: t(`colour.${value}`),
					})),
				]}
				onChoose={(colour) => setFormat({ ...format(), colour: colour || undefined })}
			/>
		</SettingDialog>
	);
}
