import type { SourceFile, ts } from "ts-morph";
import { cognitiveComplexity } from "./complexity.ts";
import { functionName, functionsWithBody } from "./functions.ts";
import { type FunctionInfo, functionLimitFindings, lineCount, nonBlankLines } from "./limits.ts";
import { type Context, code, type Finding, finding, hasRole, type ToolFile } from "./types.ts";

function checkMaxLines(context: Context, file: ToolFile): Finding[] {
	const limit = file.role?.maxLines;
	if (limit === undefined) return [];
	const lines = lineCount(context.read(file.path));
	if (lines <= limit) return [];
	return [
		finding(
			"max-lines",
			file.path,
			`${code(file.path)} has ${lines} lines; the limit for ${file.role?.id} files is ${limit}. ` +
				"Split it: move helpers into their own files and keep one responsibility per file.",
		),
	];
}

function describeFunction(source: ts.SourceFile, node: ts.FunctionLikeDeclaration): FunctionInfo {
	const params = node.parameters.filter((param) => param.name.getText() !== "this");
	return {
		name: functionName(node),
		line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
		lines: nonBlankLines(node.getText()),
		params: params.length,
		complexity: cognitiveComplexity(node),
	};
}

function functionsOf(source: SourceFile): FunctionInfo[] {
	const compiled = source.compilerNode;
	return functionsWithBody(compiled).map((node) => describeFunction(compiled, node));
}

export function checkSize(context: Context): Finding[] {
	return context.files.flatMap((file) => {
		const found = checkMaxLines(context, file);
		const source = context.sources.get(file.path);
		if (source === undefined) return found;
		const isTest = hasRole(file, "unit-test", "e2e-test", "bench-flow");
		const limits = context.structure.limits;
		return [...found, ...functionLimitFindings(file.path, functionsOf(source), limits, !isTest)];
	});
}
