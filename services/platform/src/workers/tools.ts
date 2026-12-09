import { cached } from "../cached-source.ts";
import { parseEnvironments } from "../environments.ts";
import { ReleaseReader, type ReleaseSource } from "../store.ts";
import { serveTool } from "../tools-handler.ts";
import type { WorkerEnv } from "./env.ts";

let source: ReleaseSource | undefined;

export default {
	fetch(request: Request, env: WorkerEnv): Promise<Response> {
		source ??= cached(new ReleaseReader(env.RELEASES));
		const toOrigin = env.OTHER_HOSTS === "origin" ? (other: Request) => fetch(other) : undefined;
		return serveTool(request, source, parseEnvironments(env.ENVIRONMENTS), toOrigin);
	},
};
