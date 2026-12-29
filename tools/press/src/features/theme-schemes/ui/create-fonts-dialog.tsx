import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { fontChoice, showFontSamples } from "../../../model/font-choices.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { NameField } from "../../../shared/ui/name-field.tsx";
import { t } from "../../../text.ts";
import {
	acceptScheme,
	closeScheme,
	createdScheme,
	type FontSettings,
	fontSettings,
	listedFonts,
} from "../state.ts";
import "./create-fonts-dialog.css";

/** Asks for the heading and the body font of a new font scheme and for its name. */
export function CreateFontsDialog(props: { session: HeadlessSession }) {
	const [opened, setOpened] = createSignal<FontSettings>(fontSettings({}));
	const [settings, setSettings] = createSignal<FontSettings>(opened());
	const change = (changed: Partial<FontSettings>) => setSettings({ ...settings(), ...changed });
	const open = () => {
		setOpened(fontSettings({}));
		setSettings(opened());
		void showFontSamples();
	};
	return (
		<DefineDialog
			open={createdScheme() === "fonts"}
			title={t("theme-schemes.create-fonts")}
			acceptLabel={t("theme-schemes.save")}
			onOpen={open}
			onAccept={() => void acceptScheme(props.session, settings())}
			onClose={closeScheme}
		>
			<ListSetting
				label={t("theme-schemes.heading-font")}
				choices={listedFonts(opened().headingFont)}
				chosen={settings().headingFont}
				nameOf={(font) => font}
				onChoose={(headingFont) => change({ headingFont })}
			/>
			<ListSetting
				label={t("theme-schemes.body-font")}
				choices={listedFonts(opened().bodyFont)}
				chosen={settings().bodyFont}
				nameOf={(font) => font}
				onChoose={(bodyFont) => change({ bodyFont })}
			/>
			<div class="font-pair" aria-hidden="true">
				<span class="font-pair__heading" style={fontChoice(settings().headingFont).sample}>
					{t("theme-schemes.sample-heading")}
				</span>
				<span style={fontChoice(settings().bodyFont).sample}>{t("theme-schemes.sample-body")}</span>
			</div>
			<NameField name={settings().name} onType={(name) => change({ name })} />
		</DefineDialog>
	);
}
