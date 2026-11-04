import type { MetricsResult, ToolMetrics } from "./index.ts";

const COLUMNS: (keyof ToolMetrics)[] = [
	"duplicated_lines",
	"largest_file_lines",
	"deepest_import_chain",
	"import_cycles",
	"shared_exports",
	"average_complexity",
	"functions",
	"baseline_entries",
];

/** A plain-text table with one row per tool. */
export function formatMetrics(result: MetricsResult): string {
	const rows = [
		["tool", ...COLUMNS],
		...Object.entries(result.tools).map(([tool, metrics]) => [
			tool,
			...COLUMNS.map((column) => String(metrics[column])),
		]),
	];
	const widths = ["tool", ...COLUMNS].map((_, index) =>
		Math.max(...rows.map((row) => row[index]?.length ?? 0)),
	);
	const pad = (cell: string, index: number) =>
		index === 0 ? cell.padEnd(widths[index] ?? 0) : cell.padStart(widths[index] ?? 0);
	return rows.map((row) => row.map(pad).join("  ")).join("\n");
}
