import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, For } from "solid-js";
import { currentDocument } from "../../../model/document.ts";
import { schemeSample } from "../../../model/scheme-samples.ts";
import { colourHex } from "../../../model/text-colour.ts";
import { ColourField } from "../../../shared/ui/colour-field.tsx";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { NameField } from "../../../shared/ui/name-field.tsx";
import { t } from "../../../text.ts";
import {
	acceptScheme,
	COLOUR_KEYS,
	type ColourKey,
	type ColourSettings,
	closeScheme,
	colourSettings,
	createdScheme,
} from "../state.ts";
import "./create-colours-dialog.css";

/** Asks for the twelve colours of a new colour scheme and for its name. */
export function CreateColoursDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal<ColourSettings>(colourSettings({}));
	const change = (changed: Partial<ColourSettings>) => setSettings({ ...settings(), ...changed });
	const choose = (key: ColourKey, chosen: string) => {
		const colour = colourHex(chosen, currentDocument().looks.theme);
		change({ colours: { ...settings().colours, [key]: colour } });
	};
	return (
		<DefineDialog
			open={createdScheme() === "colours"}
			title={t("theme-schemes.create-colours")}
			isWide={true}
			acceptLabel={t("theme-schemes.save")}
			others={
				<button type="button" onClick={() => change({ colours: colourSettings({}).colours })}>
					{t("theme-schemes.reset")}
				</button>
			}
			onOpen={() => setSettings(colourSettings({}))}
			onAccept={() => void acceptScheme(props.session, settings())}
			onClose={closeScheme}
		>
			<div class="create-colours">
				<fieldset class="create-colours__buttons" aria-label={t("colour.theme")}>
					<For each={COLOUR_KEYS}>
						{(key) => (
							<ColourField
								label={t(`theme-schemes.colour-${key}`)}
								colour={settings().colours[key]}
								onChoose={(chosen) => choose(key, chosen)}
							/>
						)}
					</For>
				</fieldset>
				<img class="create-colours__sample" alt="" src={schemeSample(settings().colours)} />
			</div>
			<NameField name={settings().name} onType={(name) => change({ name })} />
		</DefineDialog>
	);
}
