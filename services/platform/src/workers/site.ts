import { parseEnvironments } from "../environments.ts";
import { serveSite } from "../site-handler.ts";
import { ReleaseReader } from "../store.ts";
import type { WorkerEnv } from "./env.ts";

export default {
	fetch(request: Request, env: WorkerEnv): Promise<Response> {
		const assets = env.ASSETS;
		const accounts = env.ACCOUNTS;
		return serveSite(request, {
			source: new ReleaseReader(env.RELEASES),
			configs: parseEnvironments(env.ENVIRONMENTS),
			assets: (asset) =>
				assets === undefined
					? Promise.resolve(new Response("No assets", { status: 404 }))
					: assets.fetch(asset),
			...(accounts === undefined ? {} : { api: (api: Request) => accounts.fetch(api) }),
		});
	},
};
