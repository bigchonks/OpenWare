import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, relative } from "node:path";
import { ts } from "ts-morph";
import { type Backend, MUTANT, type Mutant, type Place, REACH } from "./backend.ts";
import { edits, instrumented, parsed, SWITCH } from "./mutate.ts";

// The backend for browser tools, which Node runs from their TypeScript as it is.

/** The module every changed file gets its switch from, in the tool's src folder. */
const RUNTIME = "__mutation.ts";

// The tool's process reads which bug is on as it starts, so nothing in the tool can change it. Audio
// code asks these switches millions of times a second, so they do as little as possible.
function runtime(bugs: number): string {
	return `import { appendFileSync } from "node:fs";
const on = Number(process.env.${MUTANT} ?? "0");
const reach = process.env.${REACH};
const seen = new Uint8Array(${bugs + 1});
function note(id: number): void {
	seen[id] = 1;
	appendFileSync(reach ?? "", id + "\\n");
}
export const ${SWITCH}: (id: number) => boolean =
	reach === undefined ? (id) => id === on : (id) => (seen[id] === 0 && note(id), false);
`;
}

/** The module names a file imports or exports from, those imported on demand included. */
function imported(file: ts.SourceFile): string[] {
	const names: string[] = [];
	const visit = (node: ts.Node): void => {
		const isImport = ts.isImportDeclaration(node) || ts.isExportDeclaration(node);
		const onDemand =
			ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword;
		const name = isImport ? node.moduleSpecifier : onDemand ? node.arguments[0] : undefined;
		if (name !== undefined && ts.isStringLiteralLike(name)) names.push(name.text);
		ts.forEachChild(node, visit);
	};
	visit(file);
	return names;
}

/**
 * The tool's own TypeScript that its headless session runs, by path: what src/headless.ts imports,
 * directly or not. Interface code is not among it, and text.ts only looks up words to show.
 */
function sessionFiles(folder: string): Map<string, ts.SourceFile> {
	const found = new Map<string, ts.SourceFile>();
	const waiting = [join(folder, "src/headless.ts")];
	for (let path = waiting.pop(); path !== undefined; path = waiting.pop()) {
		if (found.has(path)) continue;
		const file = parsed(path, readFileSync(path, "utf8"));
		found.set(path, file);
		const from = dirname(path);
		const next = imported(file)
			.filter((name) => name.startsWith(".") && name.endsWith(".ts"))
			.map((name) => join(from, name));
		waiting.push(...next.filter((each) => each.startsWith(`${folder}/`) && existsSync(each)));
	}
	found.delete(join(folder, "src/text.ts"));
	return new Map([...found].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Writes `source` with its switches, once Node has agreed that it can run it. */
function write(path: string, text: string): void {
	try {
		stripTypeScriptTypes(text);
	} catch (error) {
		throw new Error(`The changed copy of ${path} is not TypeScript Node can run`, { cause: error });
	}
	writeFileSync(path, text);
}

async function instrument({ tree, tool }: Place): Promise<Mutant[]> {
	const folder = join(tree, tool);
	const mutants: Mutant[] = [];
	for (const [path, file] of sessionFiles(folder)) {
		const source = file.text;
		const own = edits(file).map((edit, index): Mutant => {
			const { line, character } = file.getLineAndCharacterOfPosition(edit.start);
			return {
				id: mutants.length + index + 1,
				...edit,
				file: relative(tree, path),
				line: line + 1,
				column: character + 1,
				original: source.slice(edit.start, edit.end),
			};
		});
		if (own.length === 0) continue;
		mutants.push(...own);
		const name = relative(dirname(path), join(folder, "src", RUNTIME));
		const from = name.startsWith(".") ? name : `./${name}`;
		// On the first line, so a line in an error is still the line in the source.
		write(path, `import { ${SWITCH} } from "${from}"; ${instrumented(source, own)}`);
	}
	writeFileSync(join(folder, "src", RUNTIME), runtime(mutants.length));
	return mutants;
}

export const browser: Backend = {
	// Node runs the source, so there is nothing to build.
	build: async () => undefined,
	instrument,
	environment: () => ({}),
};
