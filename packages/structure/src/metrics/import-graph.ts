import type { SourceFile } from "ts-morph";
import { collectImports, resolveImport } from "../check/resolve.ts";

/** Each file and the files it imports. */
export type Graph = Map<string, string[]>;

/** Relative imports between the given files. Imports of other files, such as CSS, are left out. */
export function importGraph(sources: Map<string, SourceFile>): Graph {
	const exists = (path: string) => sources.has(path);
	return new Map(
		[...sources].map(([path, source]) => {
			const targets = collectImports(source).flatMap((ref) => {
				const target = resolveImport(path, ref.specifier, exists);
				return target.kind === "file" && target.exists ? [target.path] : [];
			});
			return [path, [...new Set(targets)]];
		}),
	);
}

class Components {
	readonly graph: Graph;
	cycles = 0;
	private counter = 0;
	private readonly index = new Map<string, number>();
	private readonly low = new Map<string, number>();
	private readonly stack: string[] = [];
	private readonly onStack = new Set<string>();

	constructor(graph: Graph) {
		this.graph = graph;
		for (const node of [...graph.keys()].sort()) if (!this.index.has(node)) this.connect(node);
	}

	private lower(node: string, value: number | undefined): void {
		this.low.set(node, Math.min(this.low.get(node) ?? 0, value ?? 0));
	}

	private connect(node: string): void {
		this.index.set(node, this.counter);
		this.low.set(node, this.counter);
		this.counter += 1;
		this.stack.push(node);
		this.onStack.add(node);
		for (const next of this.graph.get(node) ?? []) {
			if (!this.index.has(next)) {
				this.connect(next);
				this.lower(node, this.low.get(next));
			} else if (this.onStack.has(next)) {
				this.lower(node, this.index.get(next));
			}
		}
		if (this.low.get(node) === this.index.get(node)) this.close(node);
	}

	private close(node: string): void {
		let size = 0;
		for (let member = this.stack.pop(); member !== undefined; member = this.stack.pop()) {
			this.onStack.delete(member);
			size += 1;
			if (member === node) break;
		}
		if (size > 1 || (this.graph.get(node) ?? []).includes(node)) this.cycles += 1;
	}
}

/** Strongly connected components with more than one file, plus files that import themselves. */
export function importCycles(graph: Graph): number {
	return new Components(graph).cycles;
}

function withoutBackEdges(graph: Graph): Graph {
	const forward: Graph = new Map();
	const active = new Set<string>();
	const visit = (node: string): void => {
		active.add(node);
		const kept = (graph.get(node) ?? []).filter((next) => !active.has(next));
		forward.set(node, kept);
		for (const next of kept) if (!forward.has(next)) visit(next);
		active.delete(node);
	};
	for (const node of [...graph.keys()].sort()) if (!forward.has(node)) visit(node);
	return forward;
}

/** The number of imports in the longest chain of files, after dropping the back edges of cycles. */
export function deepestChain(graph: Graph): number {
	const forward = withoutBackEdges(graph);
	const depth = new Map<string, number>();
	const longest = (node: string): number => {
		const known = depth.get(node);
		if (known !== undefined) return known;
		const value = Math.max(0, ...(forward.get(node) ?? []).map((next) => 1 + longest(next)));
		depth.set(node, value);
		return value;
	};
	return Math.max(0, ...[...graph.keys()].map(longest));
}
