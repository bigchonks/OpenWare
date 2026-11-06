import { type ThemePreference, themeState } from "../services/theme.ts";
import { ChevronDownIcon, ThemeIcon } from "./icons.tsx";

/** The native Theme select. It must stay the only control whose label contains "theme". */
export function ThemeSwitch(props: { compact?: boolean }) {
	return (
		<label class={props.compact === true ? "theme-switch theme-switch--compact" : "theme-switch"}>
			<span class="theme-switch__label">Theme</span>
			<span class="theme-switch__control">
				<ThemeIcon class="theme-switch__icon" />
				<select
					value={themeState.preference()}
					onChange={(event) =>
						themeState.setPreference(event.currentTarget.value as ThemePreference)
					}
				>
					<option value="system">System</option>
					<option value="light">Light</option>
					<option value="dark">Dark</option>
				</select>
				<ChevronDownIcon size={16} class="theme-switch__chevron" />
			</span>
		</label>
	);
}
