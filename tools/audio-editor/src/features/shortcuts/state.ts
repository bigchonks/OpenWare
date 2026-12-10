import { reconcile } from "solid-js/store";
import { type Args, type Command, command } from "../../model/command.ts";
import { addStatePart, keep, keptValue, onSessionStart } from "../../model/session-parts.ts";
import { givenKeys, setGivenKeys } from "../../model/shortcuts.ts";
import { spellKeys } from "../../shared/spell-keys.ts";

interface Bound {
	name: string;
	keys: string[];
}
const MENUS = [
	...["File file project recovery", "Edit edit history clip label cut-line preferences shortcut"],
	...[
		"Select select",
		"View view meter",
		"Transport transport cursor",
		"Tracks tracks track focus",
	],
	...["Generate generate", "Effect effect", "Analyze analyze", "Tools tools tool", "Help help"],
].map((each) => each.split(" "));
const ORDERS: Record<string, (a: Row, b: Row) => number> = {
	tree: (a, b) => a.menu - b.menu,
	name: (a, b) => a.name.localeCompare(b.name),
	key: (a, b) =>
		Number(!a.keys[0]) - Number(!b.keys[0]) || (a.keys[0] ?? "").localeCompare(b.keys[0] ?? ""),
};
type Row = Bound & { id: string; menu: number; option: string };

let all: () => readonly Command[] = () => [];

function ownKeys(): Map<string, Bound> {
	const commands = new Map<string, Bound>();
	for (const { id, name, label, keys } of all()) {
		if (id === undefined) continue;
		const known = commands.get(id) ?? { name: label ?? name, keys: [] };
		commands.set(id, { ...known, keys: [...known.keys, ...(keys ? [keys] : [])] });
	}
	return commands;
}
function bound(): Map<string, Bound> {
	const commands = ownKeys();
	for (const [id, keys] of Object.entries(givenKeys)) {
		const known = commands.get(id);
		if (known) known.keys = [...keys];
	}
	return commands;
}
function known(id: unknown): Bound {
	const found = bound().get(String(id));
	if (found === undefined) throw new Error(`${String(id)} is not a command of this build.`);
	return found;
}
function give(keys: Record<string, string[]>, fresh = false): void {
	setGivenKeys(fresh ? reconcile(keys) : keys);
	keep("shortcuts", Object.fromEntries(Object.entries(givenKeys).map(([id, k]) => [id, [...k]])));
}
/** Gives a command `shortcut`; if taken, `inUse` move takes it, cancel stops, else it rejects. */
function setShortcut({ command: id, shortcut, inUse }: Args): void {
	const { name } = known(id);
	const keys = spellKeys(String(shortcut));
	const holds = (each: string) => spellKeys(each) === keys;
	const holders = [...bound()].filter(([other, each]) => other !== id && each.keys.some(holds));
	const [holder] = holders;
	if (holder !== undefined && inUse !== "move") {
		if (inUse === "cancel") return;
		throw new Error(
			`The keyboard shortcut ${keys} is already assigned to ${holder[1].name}. Choose OK to assign it to ${name} instead, or Cancel to leave it.`,
		);
	}
	const taken = holders.map(([other, each]) => [other, each.keys.filter((k) => !holds(k))]);
	give({ ...Object.fromEntries(taken), [String(id)]: [keys] });
}
// Starts with the saved shortcuts, else the factory set.
onSessionStart(() => {
	const kept = keptValue("shortcuts");
	setGivenKeys(
		reconcile(typeof kept === "object" && kept ? (kept as Record<string, string[]>) : {}),
	);
});
addStatePart(() => ({
	shortcuts: Object.fromEntries(
		[...bound()].flatMap(([id, { keys }]) => (keys.length > 0 ? [[id, keys]] : [])),
	),
}));

/** Rows ordered by menu, name or key per `view`, filtered by `search`. */
export function commandRows(view: string, search: string): Row[] {
	const wanted = search.toLowerCase();
	const rows = [...bound()].map(([id, each]) => {
		const at = MENUS.findIndex((menu) => menu.includes(id.split(".")[0] ?? ""));
		const path = `${MENUS[at]?.[0] ?? "Extra"} > ${each.name}`;
		return {
			id,
			...each,
			menu: at < 0 ? MENUS.length : at,
			option: [path, ...each.keys].join(", "),
		};
	});
	return rows.filter((row) => row.option.toLowerCase().includes(wanted)).sort(ORDERS[view]);
}
const xmlText = (text: string, back = false) =>
	[...(back ? '"<&' : '&<"')].reduce((out, char) => {
		const entity = `&#${char.charCodeAt(0)};`;
		return back ? out.replaceAll(entity, char) : out.replaceAll(char, entity);
	}, text);
/** Exported XML: id and shortcut per line. */
export function shortcutsXml(): string {
	const lines = [...bound()].flatMap(([id, { keys }]) =>
		(keys.length > 0 ? keys : [""]).map((key) => `\t<command name="${id}" key="${xmlText(key)}"/>`),
	);
	return `<?xml version="1.0" encoding="UTF-8"?>\n<shortcuts>\n${lines.join("\n")}\n</shortcuts>\n`;
}
/** Applies the shortcuts of an exported XML file. */
export function importShortcuts(xml: string): void {
	const keys: Record<string, string[]> = {};
	for (const [, id = "", key = ""] of xml.matchAll(/<command name="([^"]*)" key="([^"]*)"/g)) {
		keys[id] = [...(keys[id] ?? []), ...(key ? [xmlText(key, true)] : [])];
	}
	const commands = bound();
	give(Object.fromEntries(Object.entries(keys).filter(([id]) => commands.has(id))), true);
}

/** The Shortcuts page commands, acting on the shortcuts of the commands `commands` gives. */
export function shortcutCommands(commands: () => readonly Command[]): Command[] {
	all = commands;
	return [
		command("shortcut.set", "Set", undefined, setShortcut),
		command("shortcut.clear", "Clear", undefined, ({ command: id }) => {
			known(id);
			give({ [String(id)]: [] });
		}),
		command("shortcuts.defaults", "Defaults", undefined, () => give({}, true)),
	];
}
