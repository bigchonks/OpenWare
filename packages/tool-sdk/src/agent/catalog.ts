// What a tool's spec says about each command, read from product/agents/<project>.json, and how
// it reads as text. The same texts as openware_native::agent gives for a native tool.

export interface Described {
	name: string;
	about: string;
	type?: string;
	default?: unknown;
	min?: number;
	max?: number;
	options?: string[];
}

export interface CatalogCommand {
	id: string;
	feature: string;
	summary: string;
	args?: Described[];
	result?: string;
}

export interface Catalog {
	project: string;
	about: string;
	commands: CatalogCommand[];
	save: Described[];
	/** The ids of the commands most work is done with, which an agent is told of in full at once. */
	common?: string[];
	/** How work in the app is done best, for an agent that begins it. */
	tips?: string[];
}

function firstSentence(summary: string): string {
	return summary.split(". ")[0] ?? summary;
}

/** An argument on one line: its name, what is known of its type, default, range and options, then what it holds. */
function argument(arg: Described): string {
	const facts = [
		...(arg.type === undefined ? [] : [arg.type]),
		...(arg.default === undefined ? [] : [`default ${JSON.stringify(arg.default)}`]),
		...(arg.min === undefined || arg.max === undefined ? [] : [`${arg.min} to ${arg.max}`]),
		...(arg.options === undefined ? [] : [`one of ${arg.options.join(", ")}`]),
	];
	return `${arg.name}${facts.length > 0 ? ` (${facts.join("; ")})` : ""}: ${arg.about}`;
}

const line = (command: CatalogCommand): string =>
	`${command.id}  ${firstSentence(command.summary)}`;

const known = (catalog: Catalog, implemented: readonly string[]): CatalogCommand[] =>
	catalog.commands.filter(({ id }) => implemented.length === 0 || implemented.includes(id));

function found(catalog: Catalog, implemented: readonly string[], search: string): CatalogCommand[] {
	const words = search.toLowerCase().split(/\s+/).filter(Boolean);
	return known(catalog, implemented).filter((command) => {
		const both = `${command.id} ${command.summary}`.toLowerCase();
		return words.every((word) => both.includes(word));
	});
}

/** What one command has for the words of a search: a word of its id counts most. */
function score({ id, summary, args = [] }: CatalogCommand, words: readonly string[]): number {
	const parts = id.split(/[.-]/);
	const said = summary.toLowerCase();
	const first = firstSentence(said);
	const named = args.map(({ name, about }) => `${name} ${about}`.toLowerCase());
	const stem = (word: string) => word.replace(/(ing|ed|es|s)$/, "");
	return words.reduce((sum, word) => {
		const like = (text: string) => text.includes(stem(word));
		if (parts.some((part) => stem(part) === stem(word))) return sum + 6;
		if (like(first)) return sum + 3;
		if (like(said)) return sum + 2;
		return named.some(like) ? sum + 1 : sum;
	}, 0);
}

/** How many of the commands a search finds are described in full, and how many more by name. */
const FULL = 6;
const NAMED = 20;

/** The commands that fit a search best, the first in full, so that an agent can run them next. */
export function searched(catalog: Catalog, implemented: readonly string[], search: string): string {
	const words = [...new Set(search.toLowerCase().split(/[^a-z0-9]+/))].filter(
		(word) => word.length > 1,
	);
	const best = known(catalog, implemented)
		.map((command) => ({ command, points: score(command, words) }))
		.filter(({ points }) => points > 0)
		.sort((a, b) => b.points - a.points);
	if (best.length === 0) return "There are none.";
	const most = best[0]?.points ?? 0;
	const full = best.slice(0, FULL).filter(({ points }) => points > most / 2);
	const others = best.slice(full.length, full.length + NAMED);
	return [
		...full.map(({ command }) => describe(catalog, command.id) ?? ""),
		...(others.length === 0
			? []
			: [`Less close:\n${others.map(({ command }) => line(command)).join("\n")}`]),
	].join("\n\n");
}

/** What an agent is told of the commands as it begins: those most work takes in full, all others by id. */
export function offered(catalog: Catalog, implemented: readonly string[], most: number): string {
	const common = new Set(catalog.common ?? []);
	const all = known(catalog, implemented);
	const full = all.filter(({ id }) => common.has(id));
	if (full.length === 0) return listed(catalog, implemented, "", most);
	const others = all.filter(({ id }) => !common.has(id));
	return [
		...(catalog.tips === undefined
			? []
			: [`How to work in it:\n${catalog.tips.map((tip) => `- ${tip}`).join("\n")}`]),
		"The commands most work takes:",
		...full.map(({ id }) => describe(catalog, id) ?? ""),
		`All others by id, "text. type, bold" standing for text.type and text.bold. Look them up before you run them:\n${areas(others)}`,
	].join("\n");
}

/** The commands among `implemented` whose id or summary holds every word of `search`, one to a line. */
export function list(catalog: Catalog, implemented: readonly string[], search: string): string {
	return found(catalog, implemented, search).map(line).join("\n");
}

/** The most commands named as close to one that is not there. */
const CLOSEST = 8;

/** The commands with most of the words in `wanted`, one to a line. A word of an id counts most. */
function closest(catalog: Catalog, implemented: readonly string[], wanted: string): string {
	const words = [...new Set(wanted.toLowerCase().split(/[^a-z0-9]+/))].filter(Boolean);
	const scored = known(catalog, implemented).map((command) => {
		const parts = command.id.split(/[.-]/);
		const summary = command.summary.toLowerCase();
		const score = words.reduce(
			(sum, word) => sum + (parts.includes(word) ? 3 : 0) + (summary.includes(word) ? 1 : 0),
			0,
		);
		return { command, score };
	});
	return scored
		.filter(({ score }) => score > 0)
		.sort((a, b) => b.score - a.score)
		.slice(0, CLOSEST)
		.map(({ command }) => line(command))
		.join("\n");
}

/** The ids of the commands on a line for each area, the part of an id before its first dot. */
function areas(commands: readonly CatalogCommand[]): string {
	const names = new Map<string, string[]>();
	for (const { id } of commands) {
		const dot = id.indexOf(".");
		const area = id.slice(0, dot + 1);
		names.set(area, [...(names.get(area) ?? []), id.slice(dot + 1)]);
	}
	return [...names].map(([area, held]) => `${area} ${held.join(", ")}`.trim()).join("\n");
}

/**
 * The list as an agent gets it. One of more than `most` characters has the ids alone. A search that
 * finds nothing gets the commands closest to it.
 */
export function listed(
	catalog: Catalog,
	implemented: readonly string[],
	search: string,
	most: number,
): string {
	const commands = found(catalog, implemented, search);
	if (commands.length === 0) {
		const near = closest(catalog, implemented, search);
		return near === "" ? "There are none." : `None has all of these words. The closest:\n${near}`;
	}
	const text = commands.map(line).join("\n");
	if (text.length <= most) return text;
	return `The ids, by area: "text. type, bold" stands for text.type and text.bold.\n${areas(commands)}`;
}

/** Says that there is no command `id`, and which are close to it. */
export function missing(catalog: Catalog, implemented: readonly string[], id: string): string {
	const near = closest(catalog, implemented, id);
	return `${id} is not a command${near === "" ? "" : `. The closest:\n${near}`}`;
}

/** Commands in full, and for an id that is none, those close to it. Throws when none is a command. */
export function describeAll(
	catalog: Catalog,
	implemented: readonly string[],
	ids: readonly string[],
): string {
	const texts = ids.map((id) => describe(catalog, id) ?? missing(catalog, implemented, id));
	const text = texts.join("\n\n");
	if (ids.every((id) => describe(catalog, id) === undefined)) throw new Error(text);
	return text;
}

/** What an agent should know of a problem it met with a command: how to call it, or which there are. */
export function helped(
	catalog: Catalog,
	implemented: readonly string[],
	id: string,
	problem: string,
): string {
	const text = describe(catalog, id);
	return text === undefined
		? missing(catalog, implemented, id)
		: `${problem}\nThe command:\n${text}`;
}

type Args = Readonly<Record<string, unknown>>;

/** Why a command is not run with these arguments: it would ignore those it does not list and do something else. Empty when it lists them all. */
export function refusal(catalog: Catalog, id: string, args: Args): string {
	const command = catalog.commands.find((candidate) => candidate.id === id);
	const names = (command?.args ?? []).map((arg) => arg.name);
	const wrong = Object.keys(args).filter((name) => !names.includes(name));
	if (command === undefined || wrong.length === 0) return "";
	return `${id} has no argument ${wrong.join(", ")}, so it was not run. The command:\n${describe(catalog, id)}`;
}

const isNumber = (value: unknown): value is string =>
	typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value));

function fittedValue(value: unknown, arg: Described): unknown {
	if (typeof value !== "string") return value;
	const same = arg.options?.find((option) => option.toLowerCase() === value.trim().toLowerCase());
	if (same !== undefined) return same;
	if (arg.type === "number" && isNumber(value)) return Number(value);
	if (arg.type === "boolean" && /^(true|false)$/i.test(value)) return /^true$/i.test(value);
	return value;
}

/** The arguments as the command takes them: a number or an option is meant however it is written. */
export function fitted(catalog: Catalog, id: string, args: Args): Args {
	const known = catalog.commands.find((candidate) => candidate.id === id)?.args ?? [];
	return Object.fromEntries(
		Object.entries(args).map(([name, value]) => {
			const arg = known.find((each) => each.name === name);
			return [name, arg === undefined ? value : fittedValue(value, arg)];
		}),
	);
}

const capitalised = (text: string) =>
	text.replace(
		/(^|[\s-])([a-z])/g,
		(_, before: string, letter: string) => before + letter.toUpperCase(),
	);

/** The same arguments written another way, for a command that did not take them: numbers as numbers and names with capitals. Undefined when there is none. */
export function rewritten(args: Args): Args | undefined {
	const changed = Object.entries(args).map(([name, value]) => {
		if (isNumber(value)) return [name, Number(value)];
		return [name, typeof value === "string" && value.length < 60 ? capitalised(value) : value];
	});
	const other = Object.fromEntries(changed) as Args;
	return Object.entries(other).some(([name, value]) => value !== args[name]) ? other : undefined;
}

/** A command in full: what it does, each argument and what it resolves with. */
export function describe(catalog: Catalog, id: string): string | undefined {
	const command = catalog.commands.find((candidate) => candidate.id === id);
	if (command === undefined) return undefined;
	const args = command.args ?? [];
	return [
		id,
		`  ${command.summary}`,
		...(args.length > 0 ? ["  Arguments:", ...args.map((arg) => `    ${argument(arg)}`)] : []),
		...(command.result === undefined ? [] : [`  Result: ${command.result}`]),
	].join("\n");
}

/** The options of saving, one to a line. */
export function saveText(catalog: Catalog): string {
	return catalog.save.map(argument).join("\n");
}
