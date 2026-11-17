import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import type { Release } from "../release.ts";
import type { ByteRange, FileBody, ReleaseSource } from "../store.ts";
import { buildMemory, type LocalBuild, localBuilds, localRelease } from "./working-tree.ts";

/** Serves the working tree's builds as the production release. `refresh` rereads them. */
export class LocalSource implements ReleaseSource {
	private builds: LocalBuild[] = [];
	private release: Release | null = null;
	private readonly memory = buildMemory();

	private readonly root: string;
	private readonly fixtures: boolean;

	constructor(root: string, fixtures: boolean) {
		this.root = root;
		this.fixtures = fixtures;
	}

	/** A build is read and hashed again only when its files changed since the refresh before. */
	async refresh(): Promise<void> {
		this.builds = await localBuilds(this.root, this.fixtures, this.memory);
		this.release = localRelease(this.builds, new Date());
	}

	async current(): Promise<Release | null> {
		return this.release;
	}

	async disabledTools(): Promise<string[]> {
		return [];
	}

	/** Where a build file is on disk, and its size. */
	private located(
		tool: string,
		build: string,
		path: string,
	): { file: string; size: number } | null {
		const found = this.builds.find((entry) => entry.tool.id === tool && entry.tool.build === build);
		if (found === undefined) return null;
		const file = resolve(found.dir, path);
		if (!file.startsWith(found.dir + sep) || !existsSync(file)) return null;
		const stats = statSync(file);
		return stats.isFile() ? { file, size: stats.size } : null;
	}

	async buildFile(
		tool: string,
		build: string,
		path: string,
		range?: ByteRange,
	): Promise<FileBody | null> {
		const found = this.located(tool, build, path);
		if (found === null) return null;
		const data = new Uint8Array(readFileSync(found.file));
		const body = range === undefined ? data : data.slice(range.offset, range.offset + range.length);
		return { body, size: data.length };
	}

	async buildFileSize(tool: string, build: string, path: string): Promise<number | null> {
		return this.located(tool, build, path)?.size ?? null;
	}
}
