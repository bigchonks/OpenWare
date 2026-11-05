import { parseEnvironments } from "../environments.ts";
import { scheduledPromotion } from "../operations.ts";
import { serveSite } from "../site-handler.ts";
import { ReleaseStore } from "../store.ts";
import type { WorkerEnv } from "./env.ts";

export default {
	fetch(request: Request, env: WorkerEnv): Promise<Response> {
		const store = new ReleaseStore(env.RELEASES);
		const assets = env.ASSETS;
		return serveSite(request, {
			source: store,
			configs: parseEnvironments(env.ENVIRONMENTS),
			assets: (asset) =>
				assets === undefined
					? Promise.resolve(new Response("No assets", { status: 404 }))
					: assets.fetch(asset),
			admin: { store, token: env.ADMIN_TOKEN, now: () => new Date() },
		});
	},
	async scheduled(controller: { scheduledTime: number }, env: WorkerEnv): Promise<void> {
		await scheduledPromotion(new ReleaseStore(env.RELEASES), new Date(controller.scheduledTime));
	},
};
