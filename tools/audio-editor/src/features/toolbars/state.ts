import { createSignal } from "solid-js";
import { type Command, command, runCommand } from "../../model/command.ts";
import { addStatePart, keep, keptValue, onSessionStart } from "../../model/session-parts.ts";

const TOOLBARS: [name: string, shown: boolean][] = [
	["Transport", true],
	["Tools", true],
	["Edit", true],
	["Cut/Copy/Paste", false],
	["Playback Meter", true],
	["Play-at-Speed", true],
	["Selection", true],
	["Spectral Selection", false],
	["Time", true],
	["Snapping", true],
	["Time Signature", true],
];
const NAMES = TOOLBARS.map(([name]) => name);
const FIRST_USE = TOOLBARS.flatMap(([name, shown]) => (shown ? [name] : []));

const [shown, setShown] = createSignal(FIRST_USE);

function show(names: readonly string[]): void {
	const ordered = NAMES.filter((name) => names.includes(name));
	setShown(ordered);
	keep("toolbars", ordered);
}
// Starts with the saved toolbars, else first-use ones.
onSessionStart(() => {
	const kept = keptValue("toolbars");
	setShown(Array.isArray(kept) ? NAMES.filter((name) => kept.includes(name)) : FIRST_USE);
});
addStatePart(() => ({ toolbars: shown() }), "view");

export const toolbarShown = (name: string) => shown().includes(name);

const toolbarCommand = command("view.toolbar", "Toolbar", undefined, ({ toolbar, on }) => {
	const name = String(toolbar);
	if (!NAMES.includes(name)) throw new Error(`There is no ${name} toolbar.`);
	const showing = typeof on === "boolean" ? on : !toolbarShown(name);
	show(showing ? [...shown(), name] : shown().filter((each) => each !== name));
});
const resetCommand = command("view.reset-toolbars", "Reset Toolbars", undefined, () =>
	show(FIRST_USE),
);
export const commands = [toolbarCommand, resetCommand];

export const toolbarsMenu = {
	name: "Toolbars",
	items: [
		resetCommand,
		...NAMES.map(
			(name): Command => ({
				name: `${name} Toolbar`,
				checked: () => toolbarShown(name),
				run: () => runCommand(toolbarCommand, { toolbar: name }),
			}),
		),
	],
};
