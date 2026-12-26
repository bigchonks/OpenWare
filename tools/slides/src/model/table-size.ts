import { t } from "../text.ts";
import { optionalNumberFrom } from "./arguments.ts";
import type { Arguments } from "./command.ts";

/** The most columns, and the most rows, that a dialog makes. */
export const MOST_LINES = 75;

/** Numbers of columns and rows, as a dialog asks for them. */
export interface TableSize {
	readonly columns: number;
	readonly rows: number;
}

/** The whole number that an argument holds for a field of the dialog, or the usual one when it is left out. Throws when it holds anything else. */
function countFrom(args: Arguments, name: keyof TableSize, usual: TableSize): number {
	const label = t(`table.${name}`);
	const count = optionalNumberFrom(args, name, {
		label,
		least: 1,
		most: MOST_LINES,
		problem: "problem.range",
	});
	if (count === undefined) return usual[name];
	if (!Number.isInteger(count)) throw new Error(t("problem.whole-number", { name: label }));
	return count;
}

/** The numbers of columns and rows that a call gives, or the `usual` ones where it leaves them out. Throws when it gives others than a dialog takes. */
export function tableSizeFrom(args: Arguments, usual: TableSize): TableSize {
	return { columns: countFrom(args, "columns", usual), rows: countFrom(args, "rows", usual) };
}
