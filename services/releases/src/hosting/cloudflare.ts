/** The few Cloudflare API calls a deploy makes. Errors name the call, never a token. */
export class CloudflareApi {
	private readonly token: string;
	private readonly base: string;

	constructor(token: string, base = "https://api.cloudflare.com/client/v4") {
		this.token = token;
		this.base = base;
	}

	async call<T>(method: string, path: string, body?: unknown): Promise<T> {
		const response = await fetch(`${this.base}${path}`, {
			method,
			headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		});
		const answer = (await response.json().catch(() => ({}))) as {
			success?: boolean;
			result?: T;
			errors?: { code: number; message: string }[];
		};
		if (!response.ok || answer.success === false) {
			const errors = (answer.errors ?? []).map((error) => `${error.code} ${error.message}`);
			throw new Error(
				`${method} ${path.split("?")[0]}: HTTP ${response.status} ${errors.join("; ")}`,
			);
		}
		return answer.result as T;
	}

	async zone(name: string): Promise<{ id: string; account: string }> {
		const zones = await this.call<{ id: string; account: { id: string } }[]>(
			"GET",
			`/zones?name=${encodeURIComponent(name)}`,
		);
		const [zone] = zones;
		if (zone === undefined) throw new Error(`The API token cannot see the zone ${name}`);
		return { id: zone.id, account: zone.account.id };
	}
}
