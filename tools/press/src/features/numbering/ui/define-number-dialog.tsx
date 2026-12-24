import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, For } from "solid-js";
import { NUMBER_STYLES } from "../../../model/number-library.ts";
import { AlignmentField } from "../../../shared/ui/alignment-field.tsx";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { LabelFontDialog } from "../../../shared/ui/label-font-dialog.tsx";
import { LabelPreview } from "../../../shared/ui/label-preview.tsx";
import { t } from "../../../text.ts";
import {
	acceptNumber,
	closeDefineNumber,
	definingNumber,
	type NumberSettings,
	previewLabels,
	USUAL_SETTINGS,
} from "../state.ts";
import { NumberFormatField } from "./number-format-field.tsx";
import "./define-number-dialog.css";

/** The choice of how the number itself is written. */
function StyleField(props: {
	settings: NumberSettings;
	onChoose: (numberStyle: NumberSettings["numberStyle"]) => void;
}) {
	const choose = (name: string) =>
		props.onChoose(NUMBER_STYLES.find((each) => each === name) ?? USUAL_SETTINGS.numberStyle);
	return (
		<label class="field">
			{t("numbering.style")}
			<select
				value={props.settings.numberStyle}
				onChange={(event) => choose(event.currentTarget.value)}
			>
				<For each={NUMBER_STYLES}>{(style) => <option value={style}>{style}</option>}</For>
			</select>
		</label>
	);
}

/** Makes a number format of the user's own, and stays open on a problem with it. */
export function DefineNumberDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal(USUAL_SETTINGS);
	const [isAskingFont, setAskingFont] = createSignal(false);
	const change = (changed: Partial<NumberSettings>) => setSettings({ ...settings(), ...changed });
	return (
		<DefineDialog
			open={definingNumber()}
			title={t("numbering.define")}
			onOpen={() => setSettings(USUAL_SETTINGS)}
			onAccept={() => void acceptNumber(props.session, settings())}
			onClose={closeDefineNumber}
			nested={
				<LabelFontDialog
					open={isAskingFont()}
					hasFonts={true}
					format={settings().font}
					onAccept={(font) => change({ font })}
					onClose={() => setAskingFont(false)}
				/>
			}
		>
			<div class="define-number-dialog__style">
				<StyleField settings={settings()} onChoose={(numberStyle) => change({ numberStyle })} />
				<button type="button" onClick={() => setAskingFont(true)}>
					{t("list-label.font")}
				</button>
			</div>
			<NumberFormatField format={settings().format} onType={(format) => change({ format })} />
			<AlignmentField
				alignment={settings().alignment}
				onChoose={(alignment) => change({ alignment })}
			/>
			<LabelPreview
				labels={previewLabels(settings())}
				format={settings().font}
				alignment={settings().alignment}
			/>
		</DefineDialog>
	);
}
