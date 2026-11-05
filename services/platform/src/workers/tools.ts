import { parseEnvironments } from "../environments.ts";
import type { Environment, Release } from "../release.ts";
import { ReleaseReader, type ReleaseSource } from "../store.ts";
import { serveTool } from "../tools-handler.ts";
import type { WorkerEnv } from "./env.ts";

const CACHE_MS = 5000;

/** Keeps each environment's release and the turned-off tools for a few seconds per isolate. */
function cached(store: ReleaseReader): ReleaseSource {
	const releases = new Map<Environment, { at: number; value: Promise<Release | null> }>();
	let disabled: { at: number; value: Promise<string[]> } | undefined;
	const fresh = (entry: { at: number } | undefined) =>
		entry !== undefined && Date.now() - entry.at < CACHE_MS;
	return {
		current(environment) {
			const entry = releases.get(environment);
			if (entry !== undefined && fresh(entry)) return entry.value;
			const value = store.current(environment);
			releases.set(environment, { at: Date.now(), value });
			return value;
		},
		disabledTools() {
			if (disabled === undefined || !fresh(disabled))
				disabled = { at: Date.now(), value: store.disabledTools() };
			return disabled.value;
		},
		buildFile: (tool, build, path) => store.buildFile(tool, build, path),
	};
}

let source: ReleaseSource | undefined;

export default {
	fetch(request: Request, env: WorkerEnv): Promise<Response> {
		source ??= cached(new ReleaseReader(env.RELEASES));
		return serveTool(request, source, parseEnvironments(env.ENVIRONMENTS));
	},
};
