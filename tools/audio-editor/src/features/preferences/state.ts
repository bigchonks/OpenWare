import { createSignal } from "solid-js";
import { type Args, type Command, command } from "../../model/command.ts";
import {
	FACTORY_PREFERENCES,
	type Preferences,
	preferences,
	setPreferences,
} from "../../model/preferences.ts";
import {
	addStatePart,
	changePreferences,
	keptValue,
	onSessionStart,
	restartFeatures,
} from "../../model/session-parts.ts";

const [preferencesOpen, setPreferencesOpen] = createSignal(false);

function checkedSetting([key, value]: [string, unknown]): [string, unknown] {
	const factory = FACTORY_PREFERENCES[key as keyof Preferences];
	if (factory === undefined) throw new Error(`${key} is not a setting.`);
	const fits =
		typeof value === typeof factory && (typeof value !== "number" || Number.isFinite(value));
	if (!fits) throw new Error(`${key} takes a ${typeof factory}.`);
	return [key, value];
}
function setSettings(args: Args): void {
	changePreferences(Object.fromEntries(Object.entries(args).map(checkedSetting)));
}
// Starts with the last kept settings, else the factory settings.
onSessionStart(() => {
	const kept = keptValue("preferences");
	setPreferences({ ...FACTORY_PREFERENCES, ...(typeof kept === "object" ? kept : {}) });
});
addStatePart(() => ({ preferences: { ...preferences } }));

export const setPreferencesCommand = command("preferences.set", "OK", undefined, setSettings);
const restartCommand = command("app.restart", "Restart", undefined, ({ crash }) =>
	restartFeatures(crash === true),
);
export const commands = [setPreferencesCommand, restartCommand];

export const preferencesItem: Command = {
	name: "Preferences",
	keys: "Ctrl+P",
	run: () => setPreferencesOpen(true),
};
export { preferencesOpen, setPreferencesOpen };
