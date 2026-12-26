import type { Mutant } from "./backend.ts";
import type { Prepared } from "./prepare.ts";
import type { Result } from "./trial.ts";

export interface About {
	project: string;
	repository: string;
	commit: string;
	seed: string;
	/** The part of the tool a source file belongs to. */
	partOf: (file: string) => string;
}

/** How many bugs of one part came to what. */
interface Counts {
	/** Every bug that could be tried, and those of them no test reaches. */
	bugs: number;
	notReached: number;
	/** The bugs that were tried: caught includes those caught by the time limit. */
	tried: number;
	caught: number;
	byTimeLimit: number;
	survived: number;
	/** Caught out of tried, from 0 to 1, or null when none was tried. */
	share: number | null;
}

interface Survivor
	extends Pick<Mutant, "id" | "file" | "line" | "column" | "kind" | "original" | "text"> {
	part: string;
	ran: string[];
}

export interface Report {
	project: string;
	repository: string;
	commit: string;
	seed: string;
	total: Counts;
	/** The bugs a test reaches that this run did not try, and those whose test process ended by itself. */
	leftOut: number;
	notRun: number[];
	/** The tests that fail on the unbroken tool, which no bug was held against. */
	failingAnyway: string[];
	parts: Record<string, Counts>;
	survivors: Survivor[];
}

function counts(
	mutants: readonly Mutant[],
	reached: ReadonlySet<number>,
	results: ReadonlyMap<number, Result>,
): Counts {
	const own = mutants.flatMap(({ id }) => results.get(id) ?? []);
	const having = (status: Result["status"]) => own.filter((each) => each.status === status).length;
	const byTimeLimit = having("time limit");
	const caught = having("caught") + byTimeLimit;
	const survived = having("survived");
	const tried = caught + survived;
	return {
		bugs: mutants.length,
		notReached: mutants.filter(({ id }) => !reached.has(id)).length,
		tried,
		caught,
		byTimeLimit,
		survived,
		share: tried === 0 ? null : caught / tried,
	};
}

export function reportOf(
	about: About,
	{ mutants, files }: Prepared,
	results: readonly Result[],
): Report {
	const { partOf, ...names } = about;
	const byId = new Map(results.map((result) => [result.id, result]));
	const reached = new Set(files.flatMap((file) => file.reaches));
	const parts = [...Map.groupBy(mutants, (mutant) => partOf(mutant.file))].sort(([a], [b]) =>
		a < b ? -1 : 1,
	);
	const total = counts(mutants, reached, byId);
	const notRun = results.filter(({ status }) => status === "not run").map(({ id }) => id);
	return {
		...names,
		total,
		leftOut: total.bugs - total.notReached - total.tried - notRun.length,
		notRun,
		failingAnyway: files.flatMap((file) => file.failing).sort(),
		parts: Object.fromEntries(parts.map(([part, own]) => [part, counts(own, reached, byId)])),
		survivors: mutants
			.filter(({ id }) => byId.get(id)?.status === "survived")
			.map(({ id, file, line, column, kind, original, text }) => ({
				id,
				file,
				line,
				column,
				kind,
				original,
				text,
				part: partOf(file),
				ran: byId.get(id)?.ran ?? [],
			})),
	};
}

/** Code on one line, shortened, as a table or a list can hold it. */
function shown(code: string): string {
	const line = code.replace(/\s+/g, " ").replaceAll("`", "'");
	return `\`${line.length > 100 ? `${line.slice(0, 97)}...` : line}\``;
}

function percent(share: number | null): string {
	return share === null ? "-" : `${Math.round(share * 100)}%`;
}

function row(name: string, each: Counts): string {
	const { share, tried, caught, byTimeLimit, survived, bugs, notReached } = each;
	const cells = [name, percent(share), tried, caught, byTimeLimit, survived, bugs, notReached];
	return `| ${cells.join(" | ")} |`;
}

function survivorLines({
	id,
	file,
	line,
	column,
	kind,
	original,
	text,
	part,
	ran,
}: Survivor): string[] {
	const change =
		text === "" ? `${shown(original)} skipped` : `${shown(original)} became ${shown(text)}`;
	const tests = ran.map((each) => each.replace(/^.*\/|\.test\.ts$/g, "")).join(", ");
	return [
		`- **${file}:${line}:${column}** (${part}, bug ${id}, ${kind}): ${change}`,
		`  - ran without noticing: ${tests}`,
	];
}

export function markdown(report: Report): string {
	const { project, commit, repository, seed, total, leftOut, notRun, failingAnyway } = report;
	const lines = [
		`# How many small bugs the ${project} validation tests catch`,
		"",
		`Tool: commit ${commit} of ${repository}. Seed of the sample: ${seed}.`,
		"",
		`**${total.caught} of the ${total.tried} bugs tried were caught (${percent(total.share)})**, ${total.byTimeLimit} of them because a test took too long, and ${total.survived} survived.`,
		"",
		`This is a sample. The code behind the headless session has ${total.bugs} places for a small bug; files only the window uses, and the words the tool shows, are not among them. No passing test reaches ${total.notReached} of them. Of the other ${total.bugs - total.notReached}, ${leftOut} were left out of this run. The sample takes as many from a small feature as from a large one, so the share is not an average over all the code.`,
		...(notRun.length > 0
			? [
					"",
					`The test process ended by itself for ${notRun.length} more, which count as neither: ${notRun.join(", ")}.`,
				]
			: []),
		...(failingAnyway.length > 0
			? ["", `Left out because they fail on the unbroken tool: ${failingAnyway.join(", ")}.`]
			: []),
		"",
		"## By feature",
		"",
		"| Part of the tool | Share caught | Tried | Caught | By time limit | Survived | Possible bugs | Reached by no test |",
		"|---|---|---|---|---|---|---|---|",
		...Object.entries(report.parts).map(([part, each]) => row(part, each)),
		"",
		"## Survivors",
		"",
		...(report.survivors.length > 0 ? report.survivors.flatMap(survivorLines) : ["None."]),
		"",
	];
	return lines.join("\n");
}
