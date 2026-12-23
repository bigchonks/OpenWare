import { execFileSync } from "node:child_process";
import { type BuildFile, digestFiles } from "@openware/platform/build-id";
import type { ToolRelease } from "@openware/platform/release";
import { localBuilds, readTree } from "@openware/platform/working-tree";
import { signWorkingTree } from "./sign-downloads.ts";

export interface PublishOptions {
	root: string;
	api: string;
	token: string;
	fixtures: boolean;
	promote: boolean;
	/**
	 * Tool ids to publish. With it, only these builds are sent and every other entry of the
	 * staging release stays as it is, whoever published it. Without it, the working tree's
	 * builds replace the whole release.
	 */
	only?: string[];
}

function headCommit(root: string): string {
	try {
		return execFileSync("git", ["rev-parse", "HEAD"], {
			cwd: root,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
	} catch {
		return "0".repeat(40);
	}
}

type Call = (path: string, init?: RequestInit) => Promise<unknown>;

/** Sends each file of a build, then the list that makes the build exist. */
export async function uploadBuild(call: Call, build: string, files: BuildFile[]): Promise<void> {
	const digests = await digestFiles(files);
	const hashes = new Map(digests.map(({ path, sha256 }) => [path, sha256]));
	for (const { path, data } of files) {
		await call(`${build}/files/${path}?sha256=${hashes.get(path)}`, { method: "PUT", body: data });
	}
	await call(build, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ files: digests }),
	});
}

/** The entries of the current staging release, without those of the tools in `replaced`. */
async function stagingTools(call: Call, replaced: string[]): Promise<ToolRelease[]> {
	const state = (await call("/admin/state")) as {
		environments: { staging: { current: { tools: ToolRelease[] } | null } };
	};
	const current = state.environments.staging.current?.tools ?? [];
	return current.filter((tool) => !replaced.includes(tool.id));
}

/**
 * Publishes the working tree's builds through the release service, makes them the staging
 * release and, with `promote`, promotes staging to production. Returns the published tool ids.
 */
export async function publishWorkingTree(options: PublishOptions): Promise<string[]> {
	const call = async (path: string, init: RequestInit = {}): Promise<unknown> => {
		const headers = { Authorization: `Bearer ${options.token}`, ...(init.headers ?? {}) };
		const response = await fetch(`${options.api}${path}`, { ...init, headers });
		if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
		return response.json();
	};
	const only = options.only;
	const signed = await signWorkingTree(options.root, call, only);
	if (signed.length > 0) console.log(`Signed ${signed.join(", ")}`);
	const built = await localBuilds(options.root, options.fixtures);
	const builds = only === undefined ? built : built.filter(({ tool }) => only.includes(tool.id));
	const missing = (only ?? []).filter((id) => !builds.some(({ tool }) => tool.id === id));
	if (missing.length > 0) throw new Error(`No build in the working tree for ${missing.join(", ")}`);
	for (const { tool, dir } of builds) {
		await uploadBuild(call, `/admin/builds/${tool.id}/${tool.build}`, readTree(dir));
	}
	const commit = headCommit(options.root);
	const entries = builds.map(({ tool }) => ({ ...tool, commit }));
	const kept = only === undefined ? [] : await stagingTools(call, only);
	await call("/admin/releases", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ commit, tools: [...kept, ...entries] }),
	});
	if (options.promote) await call("/admin/promote", { method: "POST" });
	return builds.map(({ tool }) => tool.id);
}
