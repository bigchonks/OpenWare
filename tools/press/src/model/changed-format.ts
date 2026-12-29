type Settings = Readonly<Record<string, unknown>>;

/** The effects that go when another is ticked. */
const REPLACED: Readonly<Record<string, string>> = {
	strikethrough: "doubleStrikethrough",
	doubleStrikethrough: "strikethrough",
	superscript: "subscript",
	subscript: "superscript",
	smallCaps: "allCaps",
	allCaps: "smallCaps",
};

/** The numbers that start anew when what they are for changes. */
const RESTARTED: Readonly<Record<string, string>> = {
	spacing: "spacingBy",
	position: "positionBy",
	kerning: "kerningFrom",
	special: "by",
	lineSpacing: "at",
};

/** What is typed into a dialog for formatting once settings in it change, with what those take along. */
export function changedFormat(typed: Settings, changed: Settings): Settings {
	const names = Object.keys(changed);
	const restarted = names.map((name) => RESTARTED[name]);
	const kept = Object.entries(typed).filter(([name]) => !restarted.includes(name));
	const ticked = names.filter((name) => changed[name] === true);
	const replaced = ticked.flatMap((name) => REPLACED[name] ?? []);
	return {
		...Object.fromEntries(kept),
		...Object.fromEntries(replaced.map((name) => [name, false])),
		...changed,
	};
}
