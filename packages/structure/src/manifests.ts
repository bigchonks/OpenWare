import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import { parse } from "yaml";

export interface Project {
	id: string;
	/** What the app lists say about the project's app, in place of its manifest's description. */
	description?: string;
	paths: string[];
	emission_share: number;
	allowed_capabilities: string[];
	allowed_packages: string[];
	kind?: "browser" | "native";
}

export interface ToolManifest {
	id: string;
	name: string;
	description?: string;
	capabilities: string[];
	telemetry_events?: string[];
	opens?: string[];
}

export interface RegisteredTool {
	id: string;
	name: string;
	description: string;
	project: string;
	capabilities: string[];
	telemetryEvents: string[];
	/** The file name extensions the tool opens when another app hands it a file, such as `.wav`. */
	opens: string[];
	/** Directory of the tool, relative to the repository root. */
	dir: string;
}

export interface Registry {
	projects: Project[];
	tools: RegisteredTool[];
}

export class ManifestError extends Error {
	readonly problems: string[];

	constructor(problems: string[]) {
		super(`Invalid manifests:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
		this.name = "ManifestError";
		this.problems = problems;
	}
}

/**
 * Ids no tool may take. `openware` is the Openware app's entry in a release (apps/desktop).
 * `openware-window` is the program every browser tool's desktop version is made from (apps/window),
 * which keeps each app's data in a folder of that name.
 */
export const RESERVED_TOOL_IDS: readonly string[] = ["openware", "openware-window"];

const SCHEMA_FILES = ["capability.schema.json", "tool.schema.json", "projects.schema.json"];
const SHARE_TOLERANCE = 1e-9;

function compileSchemas(root: string): { tool: ValidateFunction; projects: ValidateFunction } {
	const ajv = new Ajv2020({ allErrors: true, strict: true });
	for (const file of SCHEMA_FILES) {
		ajv.addSchema(JSON.parse(readFileSync(join(root, "schemas", file), "utf8")), file);
	}
	return {
		tool: ajv.getSchema("tool.schema.json") as ValidateFunction,
		projects: ajv.getSchema("projects.schema.json") as ValidateFunction,
	};
}

function describe(file: string, errors: ErrorObject[] | null | undefined): string[] {
	return (errors ?? []).map(
		(error) => `${file}${error.instancePath || ""}: ${error.message ?? "invalid"}`,
	);
}

function readYaml(path: string): unknown {
	return parse(readFileSync(path, "utf8"));
}

function checkProjects(projects: Project[]): string[] {
	const problems: string[] = [];
	const ids = new Set<string>();
	const owners = new Map<string, string>();
	for (const project of projects) {
		if (ids.has(project.id)) problems.push(`projects.yaml: duplicate project id "${project.id}"`);
		ids.add(project.id);
		for (const path of project.paths) {
			const owner = owners.get(path);
			if (owner !== undefined)
				problems.push(`projects.yaml: ${path} is owned by both ${owner} and ${project.id}`);
			owners.set(path, project.id);
		}
	}
	const total = projects.reduce((sum, project) => sum + project.emission_share, 0);
	if (Math.abs(total - 1) > SHARE_TOLERANCE) {
		problems.push(`projects.yaml: emission shares sum to ${total}, expected 1`);
	}
	return problems;
}

/** The project whose paths hold `tools/<toolId>/`. */
export function projectOf(projects: Project[], toolId: string): Project | undefined {
	return projects.find((project) => project.paths.includes(`tools/${toolId}/**`));
}

function checkTool(
	manifest: ToolManifest,
	dirName: string,
	project: Project | undefined,
): string[] {
	const file = `tools/${dirName}/tool.yaml`;
	const problems: string[] = [];
	if (manifest.id !== dirName)
		problems.push(`${file}: id "${manifest.id}" must equal the directory name`);
	if (RESERVED_TOOL_IDS.includes(manifest.id))
		problems.push(`${file}: id "${manifest.id}" is reserved for the platform`);
	if (project === undefined)
		return [...problems, `${file}: no project in projects.yaml owns tools/${dirName}/**`];
	for (const capability of manifest.capabilities) {
		if (!project.allowed_capabilities.includes(capability)) {
			problems.push(
				`${file}: ${capability} is not in allowed_capabilities of project ${project.id}`,
			);
		}
	}
	return problems;
}

export interface LoadOptions {
	/** Extra directories holding tool folders, such as test fixtures. Relative to the root. */
	extraToolRoots?: string[];
	/** Extra projects file merged with product/projects.yaml, such as test fixtures. */
	extraProjectsFile?: string;
}

function loadProjects(root: string, options: LoadOptions, validate: ValidateFunction): Project[] {
	const files = [
		"product/projects.yaml",
		...(options.extraProjectsFile ? [options.extraProjectsFile] : []),
	];
	const projects: Project[] = [];
	const problems: string[] = [];
	for (const file of files) {
		const data = readYaml(join(root, file));
		if (!validate(data)) problems.push(...describe(file, validate.errors));
		else projects.push(...(data as { projects: Project[] }).projects);
	}
	if (problems.length > 0) throw new ManifestError(problems);
	return projects;
}

function toolDirs(root: string, options: LoadOptions): string[] {
	return ["tools", ...(options.extraToolRoots ?? [])].flatMap((base) => {
		const dir = join(root, base);
		if (!existsSync(dir)) return [];
		return readdirSync(dir, { withFileTypes: true })
			.filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, "tool.yaml")))
			.map((entry) => join(dir, entry.name));
	});
}

/** Reads and cross-checks product/projects.yaml and every tools/<id>/tool.yaml. Throws ManifestError. */
export function loadRegistry(root: string, options: LoadOptions = {}): Registry {
	const schemas = compileSchemas(root);
	const projects = loadProjects(root, options, schemas.projects);
	const problems = checkProjects(projects);
	const tools: RegisteredTool[] = [];
	for (const dir of toolDirs(root, options)) {
		const dirName = dir.split("/").at(-1) ?? "";
		const data = readYaml(join(dir, "tool.yaml"));
		if (!schemas.tool(data)) {
			problems.push(...describe(`tools/${dirName}/tool.yaml`, schemas.tool.errors));
			continue;
		}
		const manifest = data as ToolManifest;
		const project = projectOf(projects, dirName);
		problems.push(...checkTool(manifest, dirName, project));
		tools.push({
			id: manifest.id,
			name: manifest.name,
			description: project?.description ?? manifest.description ?? "",
			project: project?.id ?? "",
			capabilities: manifest.capabilities,
			telemetryEvents: manifest.telemetry_events ?? [],
			opens: manifest.opens ?? [],
			dir: relative(root, dir),
		});
	}
	if (problems.length > 0) throw new ManifestError(problems);
	return { projects, tools: tools.sort((a, b) => a.id.localeCompare(b.id)) };
}
