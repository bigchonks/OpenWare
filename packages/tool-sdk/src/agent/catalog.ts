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

/** Names the arguments given that the command does not list. Empty when there are none. */
export function ignored(catalog: Catalog, id: string, args: Readonly<Record<string, unknown>>) {
	const command = catalog.commands.find((candidate) => candidate.id === id);
	const names = (command?.args ?? []).map((arg) => arg.name);
	const wrong = Object.keys(args).filter((name) => !names.includes(name));
	if (command === undefined || wrong.length === 0) return "";
	return `${id} lists no argument ${wrong.join(", ")}, so it was probably ignored. The command:\n${describe(catalog, id)}`;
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
