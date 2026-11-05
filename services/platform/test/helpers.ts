import { type BuildFile, buildId, digestFiles } from "../src/build-id.ts";
import type { EnvironmentConfig } from "../src/environments.ts";
import type { ToolRelease } from "../src/release.ts";

export const TOKEN = "test-token";
export const COMMIT_A = "a".repeat(40);
export const COMMIT_B = "b".repeat(40);

export const CONFIGS: EnvironmentConfig[] = [
	{
		name: "production",
		shell_origin: "http://app.localhost:4173",
		tools_origin: "http://{tool}.tools.localhost:4174",
	},
	{
		name: "staging",
		shell_origin: "http://staging.app.localhost:4173",
		tools_origin: "http://{tool}.staging-tools.localhost:4174",
	},
];

const encode = (text: string) => new TextEncoder().encode(text);

export function files(version: string): BuildFile[] {
	return [
		{
			path: "index.html",
			data: encode(`<script src="assets/app.js"></script><!-- ${version} -->`),
		},
		{ path: "assets/app.js", data: encode(`console.log("${version}")`) },
	];
}

export async function idOf(buildFiles: BuildFile[]): Promise<string> {
	return buildId(await digestFiles(buildFiles));
}

export function toolEntry(id: string, build: string, commit = COMMIT_A): ToolRelease {
	return {
		id,
		name: `Tool ${id}`,
		description: "A test tool",
		project: id,
		capabilities: ["ui.toast"],
		telemetry_events: [],
		build,
		commit,
	};
}

export function uploadForm(buildFiles: BuildFile[]): FormData {
	const form = new FormData();
	for (const file of buildFiles) form.append(file.path, new Blob([file.data]), file.path);
	return form;
}
