import type { ts } from "ts-morph";
import { jaccard, normalizedTokens, tokenGrams } from "./clone-shape.ts";
import { functionName, functionsWithBody } from "./functions.ts";
import { type Context, code, type Finding, finding, hasRole, type ToolFile } from "./types.ts";

/** Bodies shorter than this are too small to count as a reimplementation, like getters and shells. */
const MIN_TOKENS = 40;
/** Token five-gram Jaccard similarity from which two bodies count as the same function. */
const SIMILARITY = 0.9;

interface Shape {
	path: string;
	name: string | undefined;
	line: number;
	start: number;
	end: number;
	key: string;
	grams: Set<string>;
}

function shapesOf(file: ToolFile, source: ts.SourceFile): Shape[] {
	return functionsWithBody(source).flatMap((node) => {
		const body = node.body;
		if (body === undefined) return [];
		const tokens = normalizedTokens(body, source);
		if (tokens.length < MIN_TOKENS) return [];
		const name = functionName(node);
		return [
			{
				path: file.path,
				name: name === "anonymous function" ? undefined : name,
				line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
				start: node.getStart(source),
				end: node.getEnd(),
				key: tokens.join(" "),
				grams: tokenGrams(tokens),
			},
		];
	});
}

function contains(outer: Shape, inner: Shape): boolean {
	return outer.path === inner.path && outer.start <= inner.start && inner.end <= outer.end;
}

function similar(a: Shape, b: Shape): boolean {
	if (a.key === b.key) return true;
	const smaller = Math.min(a.grams.size, b.grams.size);
	const larger = Math.max(a.grams.size, b.grams.size);
	return smaller >= SIMILARITY * larger && jaccard(a.grams, b.grams) >= SIMILARITY;
}

function message(copy: Shape, original: Shape): string {
	const where = `${original.path}:${original.line}`;
	const subject = copy.name === undefined ? "This function" : code(copy.name);
	if (original.name === undefined) {
		return `${subject} repeats the function at ${where}. Give that function a name and use it instead; if two features need it, keep it in src/shared/.`;
	}
	const name = code(original.name);
	const fix =
		copy.path === original.path
			? `Call ${name} instead.`
			: `Import ${name} instead; if two features need it, keep it in src/shared/.`;
	return `${subject} repeats ${name} in ${where}. ${fix}`;
}

/** With `changed`, of two functions that both stand in files that did not change nothing is said. */
function toolFindings(shapes: Shape[], changed?: ReadonlySet<string>): Finding[] {
	const isNew = (shape: Shape) => changed === undefined || changed.has(shape.path);
	const fresh = shapes.map(isNew);
	const found: Finding[] = [];
	const reported: Shape[] = [];
	shapes.forEach((copy, index) => {
		if (reported.some((outer) => contains(outer, copy))) return;
		const original = shapes.find(
			(earlier, at) =>
				at < index &&
				(fresh[index] || fresh[at]) &&
				!contains(earlier, copy) &&
				similar(earlier, copy),
		);
		if (original === undefined) return;
		reported.push(copy);
		found.push(finding("reimplementation", copy.path, message(copy, original), copy.line));
	});
	return found;
}

/** Shared files count as existing code first, then files in path order. */
function order(a: Shape, b: Shape): number {
	const shared = (shape: Shape) => (/^tools\/[^/]+\/src\/shared\//.test(shape.path) ? 0 : 1);
	return shared(a) - shared(b) || a.path.localeCompare(b.path) || a.start - b.start;
}

function isProductionCode(file: ToolFile): boolean {
	return file.role !== undefined && !hasRole(file, "unit-test", "e2e-test", "bench-flow");
}

/** Functions that repeat another function of the same tool. Tools never share code, so tools are compared separately. */
export function checkReimplementation(context: Context): Finding[] {
	const byTool = new Map<string, Shape[]>();
	for (const file of context.files) {
		const source = context.sources.get(file.path);
		if (source === undefined || !isProductionCode(file)) continue;
		const shapes = shapesOf(file, source.compilerNode);
		byTool.set(file.tool, [...(byTool.get(file.tool) ?? []), ...shapes]);
	}
	return [...byTool.values()].flatMap((shapes) =>
		toolFindings(shapes.sort(order), context.changed),
	);
}
