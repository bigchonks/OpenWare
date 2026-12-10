import type { AudioAbout } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { type Command, command } from "../../model/command.ts";

interface Shortcut {
	id?: string;
	name: string;
	keys?: string;
}

const MENUS: [string, string[]][] = [
	["File", ["file"]],
	["Edit", ["edit", "clip", "label"]],
	["Select", ["select"]],
	["View", ["view", "zoom"]],
	["Transport", ["transport", "cursor"]],
	["Tracks", ["tracks", "track"]],
	["Generate", ["generate"]],
	["Effect", ["effect"]],
	["Analyze", ["analyze"]],
	["Tools", ["tools"]],
	["Help", ["help"]],
];

function shortcutRows(
	commands: readonly Shortcut[],
	search: string,
): { menu: string; name: string; shortcuts: string[] }[] {
	const wanted = search.toLowerCase();
	const holds = ({ name, keys = "" }: Shortcut) =>
		name.toLowerCase().includes(wanted) || keys.toLowerCase().includes(wanted);
	return MENUS.flatMap(([menu, prefixes]) =>
		commands
			.filter((each) => each.keys && prefixes.includes(each.id?.split(".")[0] ?? "") && holds(each))
			.map((each) => ({ menu, name: each.name, shortcuts: [each.keys ?? ""] })),
	);
}

const ABOUT: AudioAbout = { name: "Audio editor", version: "0.0.0" };

const [helpOpen, setHelpOpen] = createSignal<"Quick Help" | "Keyboard Shortcuts" | "About">();

/** The Help commands: Keyboard Shortcuts rows for `all`, and what About shows. */
export function helpCommands(all: () => readonly Command[]): Command[] {
	return [
		command("help.keyboard-shortcuts", "Keyboard Shortcuts", undefined, ({ search }) =>
			shortcutRows(all(), String(search ?? "")),
		),
		command("help.about", "About", undefined, () => ({ ...ABOUT })),
	];
}

export const helpMenu: Command[] = (["Quick Help", "Keyboard Shortcuts", "About"] as const).map(
	(name) => ({ name, run: () => setHelpOpen(name) }),
);

export { helpOpen, setHelpOpen };
