import { releasesReadOnce } from "../cached-source.ts";
import { parseEnvironments } from "../environments.ts";
import { type ProgressSource, progressFrom } from "../progress.ts";
import { serveSite } from "../site-handler.ts";
import { ReleaseReader, type ReleaseSource } from "../store.ts";
import type { WorkerEnv } from "./env.ts";

let source: ReleaseSource | undefined;
let progress: ProgressSource | undefined;

export default {
	fetch(request: Request, env: WorkerEnv): Promise<Response> {
		const assets = env.ASSETS;
		const accounts = env.ACCOUNTS;
		source ??= releasesReadOnce(new ReleaseReader(env.RELEASES));
		if (env.SPEC_URL) progress ??= progressFrom(env.SPEC_URL);
		return serveSite(request, {
			source,
			configs: parseEnvironments(env.ENVIRONMENTS),
			assets: (asset) =>
				assets === undefined
					? Promise.resolve(new Response("No assets", { status: 404 }))
					: assets.fetch(asset),
			...(progress === undefined ? {} : { progress }),
			...(accounts === undefined ? {} : { api: (api: Request) => accounts.fetch(api) }),
		});
	},
};
