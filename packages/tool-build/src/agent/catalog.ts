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

/** The commands among `implemented` whose id or summary holds every word of `search`, one to a line. */
export function list(catalog: Catalog, implemented: readonly string[], search: string): string {
	const words = search.toLowerCase().split(/\s+/).filter(Boolean);
	return catalog.commands
		.filter((command) => implemented.length === 0 || implemented.includes(command.id))
		.filter((command) => {
			const both = `${command.id} ${command.summary}`.toLowerCase();
			return words.every((word) => both.includes(word));
		})
		.map((command) => `${command.id}  ${firstSentence(command.summary)}`)
		.join("\n");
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
