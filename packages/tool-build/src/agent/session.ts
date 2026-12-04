import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { HeadlessFile, HeadlessSession } from "../../../tool-sdk/src/headless/index.ts";

// One session of a browser tool for a script or an agent: files are paths here and bytes in the
// tool, and the folders its files may be in are kept, as openware_native::agent keeps them.

export class AgentSession {
	private readonly tool: HeadlessSession;
	/** The folders a file has to be in, or undefined when any file will do. */
	private readonly folders: string[] | undefined;

	constructor(tool: HeadlessSession, folders?: readonly string[]) {
		this.tool = tool;
		this.folders = folders?.map((folder) => (existsSync(folder) ? realpathSync(folder) : folder));
	}

	/** `given` as a full path, refused when it is outside the session's folders. A file that does
	 * not exist yet, as one about to be saved, is judged by its folder. */
	private path(given: string): string {
		const path = resolve(given);
		if (this.folders === undefined) return path;
		const folder = dirname(path);
		const real = existsSync(path)
			? realpathSync(path)
			: existsSync(folder)
				? join(realpathSync(folder), basename(path))
				: undefined;
		const inside = (root: string) => real === root || real?.startsWith(`${root}/`);
		if (real !== undefined && this.folders.some(inside)) return real;
		throw new Error(
			`${given} is outside the folders this server may use: ${this.folders.join(", ")}. Start it with --dir <folder> to add one.`,
		);
	}

	/** A list of paths as the tool's files: each with its name and its bytes. */
	private files(paths: unknown): HeadlessFile[] {
		if (!Array.isArray(paths)) {
			throw new Error('files is a list of file paths, such as ["song.wav"]');
		}
		return paths.map((given: unknown) => {
			if (typeof given !== "string") throw new Error("each file is a path, as text");
			const path = this.path(given);
			return { name: basename(path), bytes: new Uint8Array(readFileSync(path)) };
		});
	}

	async open(paths: unknown): Promise<unknown> {
		await this.tool.open(this.files(paths));
		return null;
	}

	/** Runs `command`. An argument named `files` is a list of paths, by the specs' convention. */
	async run(command: string, args: unknown): Promise<unknown> {
		if (args !== undefined && args !== null && (typeof args !== "object" || Array.isArray(args))) {
			throw new Error("args is an object of argument names and values");
		}
		const given = { ...(args as Record<string, unknown> | undefined) };
		if ("files" in given) given.files = this.files(given.files);
		return (await this.tool.run(command, given)) ?? null;
	}

	state(): unknown {
		return this.tool.state();
	}

	/** Saves to `path` with the tool's save options and returns the name the tool gives the file. */
	async save(path: string, options: unknown): Promise<string> {
		const target = this.path(path);
		const saved = await this.tool.save((options ?? {}) as Record<string, unknown>);
		writeFileSync(target, saved.bytes);
		return saved.name;
	}

	commands(): string[] {
		return this.tool.commands();
	}
}
