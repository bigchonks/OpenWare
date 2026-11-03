import { dirOf, stem } from "../names.ts";
import { type Context, code, type Finding, finding, type ToolFile } from "./types.ts";

const SOURCE_EXTENSIONS = [".ts", ".tsx"];

function siblingCandidates(file: ToolFile): string[] {
	const base = `${dirOf(file.path)}/${stem(file.path)}`;
	const isTest = /\.test\.tsx?$/.test(file.path);
	const extensions = isTest ? SOURCE_EXTENSIONS : [".tsx"];
	return extensions.map((extension) => base + extension);
}

function missingSibling(file: ToolFile, candidates: string[]): Finding {
	const name = file.path.split("/").at(-1) ?? file.path;
	const what = /\.test\.tsx?$/.test(file.path)
		? "A test sits next to the file it tests"
		: "A style sits next to its component";
	return finding(
		"requires-sibling",
		file.path,
		`${code(name)} has no matching source file. ${what}: add ${candidates.map(code).join(" or ")}, or move ${code(name)} next to the file it belongs to.`,
	);
}

export function checkSiblings(context: Context): Finding[] {
	return context.files.flatMap((file) => {
		if (file.role?.requiresSibling !== true) return [];
		const candidates = siblingCandidates(file);
		const found = candidates.some((path) => {
			const sibling = context.byPath.get(path);
			return sibling !== undefined && sibling.role?.requiresSibling !== true;
		});
		return found ? [] : [missingSibling(file, candidates)];
	});
}
