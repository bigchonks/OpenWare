import type { SourceFile, ts } from "ts-morph";
import { cognitiveComplexity } from "./complexity.ts";
import { functionName, functionsWithBody } from "./functions.ts";
import { type FunctionInfo, functionLimitFindings, nonBlankLines } from "./limits.ts";
import type { Context, Finding } from "./types.ts";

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

/** The limits on a function's parameters and complexity. Files and functions may be any length. */
export function checkSize(context: Context): Finding[] {
	return context.files.flatMap((file) => {
		const source = context.sources.get(file.path);
		if (source === undefined) return [];
		return functionLimitFindings(file.path, functionsOf(source), context.structure.limits);
	});
}
