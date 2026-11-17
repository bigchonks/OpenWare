import { releasesReadOnce } from "../cached-source.ts";
import { parseEnvironments } from "../environments.ts";
import { serveSite } from "../site-handler.ts";
import { ReleaseReader, type ReleaseSource } from "../store.ts";
import type { WorkerEnv } from "./env.ts";

let source: ReleaseSource | undefined;

export default {
	fetch(request: Request, env: WorkerEnv): Promise<Response> {
		const assets = env.ASSETS;
		const accounts = env.ACCOUNTS;
		source ??= releasesReadOnce(new ReleaseReader(env.RELEASES));
		return serveSite(request, {
			source,
			configs: parseEnvironments(env.ENVIRONMENTS),
			assets: (asset) =>
				assets === undefined
					? Promise.resolve(new Response("No assets", { status: 404 }))
					: assets.fetch(asset),
			...(accounts === undefined ? {} : { api: (api: Request) => accounts.fetch(api) }),
		});
	},
};
