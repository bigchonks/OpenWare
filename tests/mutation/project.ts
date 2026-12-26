import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parse } from "yaml";

/** What the tester needs of a project: product/projects.yaml and its spec in product/spec. */
export interface Project {
	id: string;
	native: boolean;
	/** The tool's folder, such as tools/press. */
	tool: string;
	/** The folders of its validation tests. */
	validation: string[];
	/** The id of each feature of the spec, by the name of its folder in the tool. */
	features: Readonly<Record<string, string>>;
}

interface Listed {
	id: string;
	kind?: string;
	paths: [string];
	validation?: string[];
}

function yaml(root: string, file: string): unknown {
	return parse(readFileSync(join(root, "product", file), "utf8"));
}

export function loadProject(root: string, id: string): Project {
	const { projects } = yaml(root, "projects.yaml") as { projects: Listed[] };
	const listed = projects.find((project) => project.id === id);
	if (listed === undefined) {
		const known = projects.map((project) => project.id).join(", ");
		throw new Error(`${id} is not a project. The projects are ${known}`);
	}
	const spec = yaml(root, `spec/${id}.yaml`) as { features: { id: string; directory: string }[] };
	return {
		id,
		native: listed.kind === "native",
		tool: listed.paths[0].replace(/\/\*\*$/, ""),
		validation: listed.validation ?? [`tests/validation/${id}`],
		features: Object.fromEntries(spec.features.map((each) => [each.directory, each.id])),
	};
}

/**
 * The project's validation test files. The bad-input tests give a command wrong arguments and only
 * ask for an answer, so they say nothing about what a command does; they are also the slowest.
 */
export function testFiles(root: string, project: Project, badInput: boolean): string[] {
	const files = project.validation.flatMap((folder) =>
		readdirSync(join(root, folder))
			.filter((name) => name.endsWith(".test.ts"))
			.map((name) => `${folder}/${name}`),
	);
	const wanted = (file: string) =>
		badInput || !readFileSync(join(root, file), "utf8").includes("/harness/hostile.ts");
	return files.filter(wanted).sort();
}

/**
 * The part of the tool a source file belongs to: a feature of the spec, by its id, or the folder or
 * file of code the features share, such as src/model.
 */
export function partOf({ tool, features }: Project, file: string): string {
	const [src = "", first = "", folder = ""] = file.slice(tool.length + 1).split("/");
	if (first !== "features") return `${src}/${first}`;
	return features[folder.replace(/\.\w+$/, "")] ?? `${src}/${first}/${folder}`;
}

/** Whether a test file is the one a part's own feature has its tests in. */
export function isOwnTest(file: string, source: string): boolean {
	return source.split("/").includes(basename(file, ".test.ts"));
}
