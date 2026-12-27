import { createSignal } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { namedChoices } from "../../../shared/named-choices.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { SettingsDialog } from "../../../shared/ui/settings-dialog.tsx";
import { TextField } from "../../../shared/ui/text-field.tsx";
import { t } from "../../../text.ts";
import { type FontSettings, fontSettings, schemeFonts, themeFontsDialog } from "../state.ts";
import { FontSample } from "./font-sample.tsx";
import { SaveCancel } from "./save-cancel.tsx";
import "./theme-fonts-dialog.css";

/** The dialog's settings, which start as the theme has them each time it opens. */
function Settings(props: { session: Session }) {
	const opened = fontSettings();
	const [settings, setSettings] = createSignal(opened);
	const type = (typed: Partial<FontSettings>) => setSettings((before) => ({ ...before, ...typed }));
	const save = () =>
		void themeFontsDialog.run(props.session, "design.create-theme-fonts", { ...settings() });
	const fontsWith = (own: string) => namedChoices(schemeFonts(own), (font) => font);
	return (
		<div class="theme-fonts-dialog__settings" role="none" onKeyDown={acceptOnEnter(save)}>
			<ChoiceField
				label={t("theme-schemes.heading-font")}
				value={settings().headingFont}
				choices={fontsWith(opened.headingFont)}
				onChange={(headingFont) => type({ headingFont })}
			/>
			<ChoiceField
				label={t("theme-schemes.body-font")}
				value={settings().bodyFont}
				choices={fontsWith(opened.bodyFont)}
				onChange={(bodyFont) => type({ bodyFont })}
			/>
			<div class="theme-fonts-dialog__sample" aria-hidden="true">
				<p class="theme-fonts-dialog__heading">
					<FontSample font={settings().headingFont} text={t("theme-schemes.heading-sample")} />
				</p>
				<p>
					<FontSample font={settings().bodyFont} text={t("theme-schemes.body-sample")} />
				</p>
			</div>
			<TextField
				label={t("theme-schemes.name")}
				value={settings().name}
				onType={(name) => type({ name })}
			/>
			<DialogProblem text={themeFontsDialog.problem()} />
			<SaveCancel onSave={save} onCancel={themeFontsDialog.close} />
		</div>
	);
}

/** Asks for the heading font, the body font and the name of a font scheme. `onClosed` puts the focus back where it was. */
export function ThemeFontsDialog(props: { session: Session; onClosed: () => void }) {
	return (
		<SettingsDialog
			title={t("theme-schemes.create-fonts")}
			class="theme-fonts-dialog"
			dialog={themeFontsDialog}
			onClosed={props.onClosed}
		>
			<Settings session={props.session} />
		</SettingsDialog>
	);
}
