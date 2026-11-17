import { cached } from "../cached-source.ts";
import { parseEnvironments } from "../environments.ts";
import { ReleaseReader, type ReleaseSource } from "../store.ts";
import { serveTool } from "../tools-handler.ts";
import type { WorkerEnv } from "./env.ts";

let source: ReleaseSource | undefined;

export default {
	fetch(request: Request, env: WorkerEnv): Promise<Response> {
		source ??= cached(new ReleaseReader(env.RELEASES));
		return serveTool(request, source, parseEnvironments(env.ENVIRONMENTS));
	},
};
