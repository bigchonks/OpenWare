import { Show } from "solid-js";
import type { GivenBox } from "../../../model/box-settings.ts";
import type { Arguments } from "../../../model/command.ts";
import { boxScopes } from "../../../model/format-box.ts";
import { typedSettings } from "../../../model/typed-settings.ts";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { t } from "../../../text.ts";
import { shownBox } from "../state.ts";
import { BordersTab } from "./borders-tab.tsx";
import { ShadingTab } from "./shading-tab.tsx";
import "./box-form.css";

/** The Borders tab or the Shading tab, and what they are for. `typed` holds the settings changed in both. */
export function BoxForm(props: {
	tab: "borders" | "shading";
	typed: Arguments;
	onType: (typed: Arguments) => void;
	/** Opens the dialog for the space between text and border. */
	onOptions: () => void;
}) {
	const settings = typedSettings(shownBox, () => props.typed);
	const change = (changed: GivenBox) => props.onType({ ...props.typed, ...changed });
	return (
		<div class="box-form">
			<Show
				when={props.tab === "borders"}
				fallback={<ShadingTab settings={settings()} onChange={change} />}
			>
				<BordersTab settings={settings()} onChange={change} onOptions={props.onOptions} />
			</Show>
			<ListSetting
				label={t("borders.apply-to")}
				choices={boxScopes()}
				chosen={settings().applyTo}
				nameOf={(scope) => t(`borders.scope-${scope}`)}
				onChoose={(applyTo) => change({ applyTo })}
			/>
		</div>
	);
}
