import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import {
	LISTED_FORMATTING,
	STYLE_ORDERS,
	STYLES_SHOWN,
	type StyleOptions,
	styleOptionsWith,
} from "../../../model/style-options.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { TickBoxes } from "../../../shared/ui/tick-boxes.tsx";
import { t } from "../../../text.ts";
import { acceptOptions, isSettingPane, setIsSettingPane } from "../state.ts";
import "./pane-options-dialog.css";

/** The keys that the choices of the lists are named by. */
const SHOWN_KEYS = {
	Recommended: "styles-pane.show-recommended",
	"In use": "styles-pane.show-in-use",
	"In current document": "styles-pane.show-in-document",
	"All styles": "styles-pane.show-all",
} as const;
const ORDER_KEYS = {
	Alphabetical: "styles-pane.sort-alphabetical",
	"As Recommended": "styles-pane.sort-recommended",
	Font: "styles-pane.sort-font",
	"Based on": "styles-pane.sort-based-on",
	"By type": "styles-pane.sort-type",
} as const;

const NAMING = ["showNextHeading", "hideBuiltInName"] as const;

const SWITCH_KEYS = {
	paragraphFormatting: "styles-pane.paragraph-formatting",
	fontFormatting: "styles-pane.font-formatting",
	bulletFormatting: "styles-pane.bullet-formatting",
	showNextHeading: "styles-pane.next-heading",
	hideBuiltInName: "styles-pane.hide-built-in",
} as const;

/** The settings of the dialog, which hands on each that changes. */
function OptionsForm(props: { options: StyleOptions; onChange: (changed: Arguments) => void }) {
	return (
		<>
			<ListSetting
				label={t("styles-pane.show")}
				choices={STYLES_SHOWN}
				chosen={props.options.show}
				nameOf={(shown) => t(SHOWN_KEYS[shown])}
				onChoose={(show) => props.onChange({ show })}
			/>
			<ListSetting
				label={t("styles-pane.sort")}
				choices={STYLE_ORDERS}
				chosen={props.options.sort}
				nameOf={(order) => t(ORDER_KEYS[order])}
				onChoose={(sort) => props.onChange({ sort })}
			/>
			<TickBoxes
				heading={t("styles-pane.formatting")}
				class="pane-options-dialog__section"
				names={LISTED_FORMATTING}
				labelOf={(name) => t(SWITCH_KEYS[name])}
				isOn={(name) => props.options[name]}
				onChange={props.onChange}
			/>
			<TickBoxes
				heading={t("styles-pane.built-in-names")}
				class="pane-options-dialog__section"
				names={NAMING}
				labelOf={(name) => t(SWITCH_KEYS[name])}
				isOn={(name) => props.options[name]}
				onChange={props.onChange}
			/>
		</>
	);
}

/** Asks which styles the lists of styles show, in which order and by which names. */
export function PaneOptionsDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal<Arguments>({});
	return (
		<DefineDialog
			open={isSettingPane()}
			title={t("styles-pane.options")}
			isWide={true}
			onOpen={() => setTyped({})}
			onAccept={() => void acceptOptions(props.session, typed())}
			onClose={() => setIsSettingPane(false)}
		>
			<OptionsForm
				options={styleOptionsWith(typed())}
				onChange={(changed) => setTyped({ ...typed(), ...changed })}
			/>
		</DefineDialog>
	);
}
