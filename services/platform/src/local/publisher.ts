import { execFileSync } from "node:child_process";
import { readTree } from "./files.ts";
import { localBuilds } from "./working-tree.ts";

export interface PublishOptions {
	root: string;
	api: string;
	token: string;
	fixtures: boolean;
	promote: boolean;
}

function headCommit(root: string): string {
	try {
		return execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
	} catch {
		return "0".repeat(40);
	}
}

/**
 * Publishes the working tree's builds through the site Worker's admin API, makes them the staging
 * release and, with `promote`, promotes staging to production. Returns the published tool ids.
 */
export async function publishWorkingTree(options: PublishOptions): Promise<string[]> {
	const call = async (path: string, init: RequestInit = {}): Promise<unknown> => {
		const headers = { Authorization: `Bearer ${options.token}`, ...(init.headers ?? {}) };
		const response = await fetch(`${options.api}${path}`, { ...init, headers });
		if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
		return response.json();
	};
	const builds = await localBuilds(options.root, options.fixtures);
	for (const { tool, dir } of builds) {
		const form = new FormData();
		for (const file of readTree(dir)) form.append(file.path, new Blob([file.data]), file.path);
		await call(`/admin/builds/${tool.id}/${tool.build}`, { method: "PUT", body: form });
	}
	const commit = headCommit(options.root);
	await call("/admin/releases", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ commit, tools: builds.map(({ tool }) => ({ ...tool, commit })) }),
	});
	if (options.promote) await call("/admin/promote", { method: "POST" });
	return builds.map(({ tool }) => tool.id);
}
