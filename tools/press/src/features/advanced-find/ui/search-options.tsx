import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { For } from "solid-js";
import { DIRECTIONS, SEARCH_SWITCHES, type SearchSwitch } from "../../../model/search-options.ts";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { changeOptions, searchOptions } from "../state.ts";
import "./search-options.css";

/** The options that wildcards decide themselves: they tell capitals apart and say where words start and end. */
const DECIDED: readonly SearchSwitch[] = ["matchCase", "wholeWords"];

/** The options that every later search is made with, which take hold as they are chosen. */
export function SearchOptions(props: { session: HeadlessSession }) {
	const isLocked = (name: SearchSwitch) => searchOptions().wildcards && DECIDED.includes(name);
	return (
		<fieldset class="search-options">
			<legend>{t("advanced-find.options")}</legend>
			<ListSetting
				label={t("advanced-find.direction")}
				choices={DIRECTIONS}
				chosen={searchOptions().direction}
				nameOf={(direction) => t(`advanced-find.direction-${direction}`)}
				onChoose={(direction) => changeOptions(props.session, { direction })}
			/>
			<For each={SEARCH_SWITCHES}>
				{(name) => (
					<TickBox
						label={t(`advanced-find.${name}`)}
						checked={searchOptions()[name]}
						disabled={isLocked(name)}
						onChange={(on) => changeOptions(props.session, { [name]: on })}
					/>
				)}
			</For>
		</fieldset>
	);
}
