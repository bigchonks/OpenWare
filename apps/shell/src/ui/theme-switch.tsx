import { type ThemePreference, themeState } from "../services/theme.ts";

export function ThemeSwitch() {
	return (
		<label class="theme-switch">
			<span>Theme</span>
			<select
				value={themeState.preference()}
				onChange={(event) => themeState.setPreference(event.currentTarget.value as ThemePreference)}
			>
				<option value="system">System</option>
				<option value="light">Light</option>
				<option value="dark">Dark</option>
			</select>
		</label>
	);
}
