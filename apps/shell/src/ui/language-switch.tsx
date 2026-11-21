import { LANGUAGES } from "@suite/tool-sdk/text";
import { For } from "solid-js";
import { languageState } from "../services/language.ts";
import { ChevronDownIcon, LanguageIcon } from "./icons.tsx";

/** The native Language select: the language the apps are shown in. Each language is named in
 * itself, so a person can find their own whatever the page is in. */
export function LanguageSwitch(props: { compact?: boolean }) {
	return (
		<label class={props.compact === true ? "theme-switch theme-switch--compact" : "theme-switch"}>
			<span class="theme-switch__label">Language</span>
			<span class="theme-switch__control">
				<LanguageIcon class="theme-switch__icon" />
				<select
					value={languageState.language()}
					onChange={(event) => languageState.setLanguage(event.currentTarget.value)}
				>
					<For each={LANGUAGES}>
						{(each) => (
							<option value={each.code} lang={each.code}>
								{each.name}
							</option>
						)}
					</For>
				</select>
				<ChevronDownIcon size={16} class="theme-switch__chevron" />
			</span>
		</label>
	);
}
