import { createSignal, For } from "solid-js";
import { FONT_SIZES } from "../../../model/font-sizes.ts";
import { PICKER_COLOURS, STANDARD_COLOURS } from "../../../model/text-colour.ts";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { t } from "../../../text.ts";
import type { BulletFormat } from "../state.ts";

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
function styleOf({ bold, italic }: BulletFormat): StyleName | "" {
	const same = (name: StyleName) => STYLES[name].bold === bold && STYLES[name].italic === italic;
	return STYLE_NAMES.find(same) ?? "";
}

/** A choice between following the text, "", and values of the bullet's own. */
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
				<option value="">{t("bullets.as-text")}</option>
				<For each={props.choices}>
					{({ value, label }) => <option value={value}>{label}</option>}
				</For>
			</select>
		</label>
	);
}

/** Asks for the style, size and colour of a bullet alone, each of which follows the text until it is set. */
export function BulletFontDialog(props: {
	open: boolean;
	format: BulletFormat;
	onAccept: (format: BulletFormat) => void;
	onClose: () => void;
}) {
	const [format, setFormat] = createSignal<BulletFormat>({});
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
			title={t("bullets.font")}
			onOpen={() => setFormat(props.format)}
			onAccept={() => props.onAccept(format())}
			onClose={props.onClose}
		>
			<OwnChoice
				label={t("bullets.font-style")}
				value={styleOf(format())}
				choices={STYLE_NAMES.map((value) => ({ value, label: t(`bullets.${value}`) }))}
				onChoose={chooseStyle}
			/>
			<OwnChoice
				label={t("bullets.font-size")}
				value={String(format().size ?? "")}
				choices={FONT_SIZES.map((size) => ({ value: String(size), label: String(size) }))}
				onChoose={chooseSize}
			/>
			<OwnChoice
				label={t("bullets.font-colour")}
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
