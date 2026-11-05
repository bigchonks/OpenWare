import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import type { Release } from "../release.ts";
import type { FileBody, ReleaseSource } from "../store.ts";
import { type LocalBuild, localBuilds, localRelease } from "./working-tree.ts";

/** Serves the working tree's builds as the production release. `refresh` rereads them. */
export class LocalSource implements ReleaseSource {
	private builds: LocalBuild[] = [];
	private release: Release | null = null;

	private readonly root: string;
	private readonly fixtures: boolean;

	constructor(root: string, fixtures: boolean) {
		this.root = root;
		this.fixtures = fixtures;
	}

	async refresh(): Promise<void> {
		this.builds = await localBuilds(this.root, this.fixtures);
		this.release = localRelease(this.builds, new Date());
	}

	async current(): Promise<Release | null> {
		return this.release;
	}

	async disabledTools(): Promise<string[]> {
		return [];
	}

	async buildFile(tool: string, build: string, path: string): Promise<FileBody | null> {
		const found = this.builds.find((entry) => entry.tool.id === tool && entry.tool.build === build);
		if (found === undefined) return null;
		const file = resolve(found.dir, path);
		if (!file.startsWith(found.dir + sep) || !existsSync(file) || !statSync(file).isFile())
			return null;
		const data = new Uint8Array(readFileSync(file));
		return { body: data, size: data.length };
	}
}
