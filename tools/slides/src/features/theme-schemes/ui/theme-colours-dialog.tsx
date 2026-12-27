import type { SlidesThemeColours } from "@openware/tool-sdk/headless";
import { createSignal, For, type JSX } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { COLOUR_NAMES } from "../../../model/theme-schemes.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { ColourChoice } from "../../../shared/ui/colour-choice.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { SettingsDialog } from "../../../shared/ui/settings-dialog.tsx";
import { TextField } from "../../../shared/ui/text-field.tsx";
import { t } from "../../../text.ts";
import { type ChangedColours, colourSettings, themeColoursDialog } from "../state.ts";
import { ColoursSample } from "./colours-sample.tsx";
import { SaveCancel } from "./save-cancel.tsx";
import "./theme-colours-dialog.css";

/** Makes the button that opens the colours, given the colour in use now and what takes the one chosen, both as #RRGGBB. */
type ColourMenu = (button: {
	label: string;
	current: string;
	choose: (hex: string) => void;
}) => JSX.Element;

/** The dialog's settings, which start as the theme has them each time it opens. */
function Settings(props: { session: Session; colourMenu: ColourMenu }) {
	const [name, setName] = createSignal(colourSettings().name);
	const [changed, setChanged] = createSignal<ChangedColours>({});
	const colours = (): SlidesThemeColours => colourSettings({ colours: changed() }).colours;
	const save = () =>
		void themeColoursDialog.run(props.session, "design.create-theme-colours", {
			name: name(),
			colours: changed(),
		});
	return (
		<div class="theme-colours-dialog__settings" role="none" onKeyDown={acceptOnEnter(save)}>
			<div class="theme-colours-dialog__colours">
				<For each={COLOUR_NAMES}>
					{(colour) => (
						<ColourChoice
							menu={props.colourMenu({
								label: t(`theme-schemes.${colour}`),
								current: colours()[colour],
								choose: (hex) => setChanged((before) => ({ ...before, [colour]: hex })),
							})}
							hex={colours()[colour]}
						/>
					)}
				</For>
				<button type="button" onClick={() => setChanged({})}>
					{t("theme-schemes.reset")}
				</button>
			</div>
			<ColoursSample colours={colours()} />
			<TextField label={t("theme-schemes.name")} value={name()} onType={setName} />
			<DialogProblem text={themeColoursDialog.problem()} />
			<SaveCancel onSave={save} onCancel={themeColoursDialog.close} />
		</div>
	);
}

/** Asks for the twelve colours and the name of a colour scheme. `colourMenu` opens the colours, and `onClosed` puts the focus back where it was. */
export function ThemeColoursDialog(props: {
	session: Session;
	colourMenu: ColourMenu;
	onClosed: () => void;
}) {
	return (
		<SettingsDialog
			title={t("theme-schemes.create-colours")}
			class="theme-colours-dialog"
			dialog={themeColoursDialog}
			firstField="button"
			onClosed={props.onClosed}
		>
			<Settings session={props.session} colourMenu={props.colourMenu} />
		</SettingsDialog>
	);
}
