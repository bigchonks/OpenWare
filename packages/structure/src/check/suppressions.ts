import { SyntaxKind, ts } from "ts-morph";
import { type Context, code, type Finding, finding } from "./types.ts";

interface Comment {
	text: string;
	line: number;
}

function lineAt(text: string, position: number): number {
	let line = 1;
	for (
		let index = text.indexOf("\n");
		index !== -1 && index < position;
		index = text.indexOf("\n", index + 1)
	) {
		line += 1;
	}
	return line;
}

function tsComments(source: ts.SourceFile): Comment[] {
	const text = source.getFullText();
	const ranges = new Map<number, ts.CommentRange>();
	const add = (found: ts.CommentRange[] | undefined) => {
		for (const range of found ?? []) ranges.set(range.pos, range);
	};
	const visit = (node: ts.Node): void => {
		if (node.kind !== ts.SyntaxKind.JsxText) {
			add(ts.getLeadingCommentRanges(text, node.pos));
			add(ts.getTrailingCommentRanges(text, node.end));
		}
		for (const child of node.getChildren(source)) visit(child);
	};
	visit(source);
	return [...ranges.values()].map((range) => ({
		text: text.slice(range.pos, range.end),
		line: lineAt(text, range.pos),
	}));
}

function cssComments(text: string): Comment[] {
	return [...text.matchAll(/\/\*[\s\S]*?\*\//g)].map((match) => ({
		text: match[0],
		line: lineAt(text, match.index),
	}));
}

function forbiddenComments(path: string, comments: Comment[], forbidden: string[]): Finding[] {
	return comments.flatMap((comment) => {
		const marker = forbidden.find((item) => comment.text.includes(item));
		if (marker === undefined) return [];
		return [
			finding(
				"forbidden-comment",
				path,
				`${code(marker)} switches a check off, and suppression comments are never allowed. Remove the comment and fix the code the check reports.`,
				comment.line,
			),
		];
	});
}

function anyTypes(context: Context, path: string): Finding[] {
	const source = context.sources.get(path);
	if (source === undefined) return [];
	return source
		.getDescendantsOfKind(SyntaxKind.AnyKeyword)
		.map((node) =>
			finding(
				"no-any",
				path,
				`${code("any")} turns type checking off. Use a specific type, or ${code("unknown")} and narrow it.`,
				node.getStartLineNumber(),
			),
		);
}

export function checkSuppressions(context: Context): Finding[] {
	const forbidden = context.structure.forbiddenComments;
	return context.files.flatMap((file) => {
		const source = context.sources.get(file.path);
		if (source !== undefined) {
			const comments = tsComments(source.compilerNode);
			return [
				...forbiddenComments(file.path, comments, forbidden),
				...anyTypes(context, file.path),
			];
		}
		if (file.path.endsWith(".css")) {
			return forbiddenComments(file.path, cssComments(context.read(file.path)), forbidden);
		}
		return [];
	});
}
