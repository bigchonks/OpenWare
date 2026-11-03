import type { Limits } from "../config.ts";
import { code, type Finding, finding } from "./types.ts";

export function lineCount(text: string): number {
	if (text === "") return 0;
	return text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
}

export function nonBlankLines(text: string): number {
	return text.split("\n").filter((line) => line.trim() !== "").length;
}

export interface FunctionInfo {
	name: string;
	line: number;
	lines: number;
	params: number;
	complexity: number;
}

/** Findings for functions that break the function_lines, params or complexity limits. */
export function functionLimitFindings(
	path: string,
	functions: FunctionInfo[],
	limits: Limits,
	checkLength: boolean,
): Finding[] {
	return functions.flatMap((fn) => {
		const name = code(fn.name);
		const found: Finding[] = [];
		if (checkLength && fn.lines > limits.functionLines) {
			const message = `${name} is ${fn.lines} lines long; the limit is ${limits.functionLines}. Split it into smaller functions.`;
			found.push(finding("function-lines", path, message, fn.line));
		}
		if (fn.params > limits.params) {
			const message = `${name} takes ${fn.params} parameters; the limit is ${limits.params}. Pass one object with named fields instead.`;
			found.push(finding("params", path, message, fn.line));
		}
		if (fn.complexity > limits.complexity) {
			const message = `${name} has complexity ${fn.complexity}; the limit is ${limits.complexity}. Return early and move branches into smaller functions.`;
			found.push(finding("complexity", path, message, fn.line));
		}
		return found;
	});
}
