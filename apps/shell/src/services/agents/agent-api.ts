import type { AgentConnection } from "@openware/platform/agent-messages";
import type { AppFile } from "@openware/tool-sdk";
import { ApiError, api, apiJson } from "../api.ts";

export interface Connections {
	connections: AgentConnection[];
	paused: boolean;
}

/** What an AI app asks for when it sends the person to /account/connect, in OAuth's words. */
export interface ConnectRequest {
	client: string;
	redirect: string;
	challenge: string;
	state: string | null;
}

/** The request in a query string, or null when it is not one this site can answer. */
export function parseConnect(search: string): ConnectRequest | null {
	const params = new URLSearchParams(search);
	const [client, redirect, challenge] = ["client_id", "redirect_uri", "code_challenge"].map(
		(name) => params.get(name) ?? "",
	);
	const good =
		params.get("response_type") === "code" && params.get("code_challenge_method") === "S256";
	if (!good || !client || !redirect || !challenge) return null;
	return { client, redirect, challenge, state: params.get("state") };
}

/** The app's address with the page's answer for it. */
export function answerAddress(
	{ redirect, state }: ConnectRequest,
	answer: { code: string } | { error: "access_denied" },
): string {
	const address = new URL(redirect);
	const all = { ...answer, ...(state === null ? {} : { state }), iss: location.origin };
	for (const [name, value] of Object.entries(all)) address.searchParams.set(name, value);
	return address.href;
}

export const agentApi = {
	/** Sends the browser to another address. A test puts its own function here. */
	leave(address: string): void {
		window.location.assign(address);
	},
	/** The app that asks, and the site the answer goes to, which is null for this computer. */
	client: ({ client, redirect }: ConnectRequest) =>
		apiJson<{ name: string; site: string | null }>(
			"GET",
			`/agents/client?${new URLSearchParams({ client_id: client, redirect_uri: redirect })}`,
		),
	approve: async ({ client, redirect, challenge }: ConnectRequest) =>
		(await apiJson<{ code: string }>("POST", "/agents/approve", { client, redirect, challenge }))
			.code,
	connections: () => apiJson<Connections>("GET", "/agents"),
	disconnect: (id: string) => apiJson<null>("DELETE", `/agents/${encodeURIComponent(id)}`),
	pause: (paused: boolean) => apiJson<null>("POST", "/agents/pause", { paused }),
	/** A file an AI app sent from its computer, or undefined. */
	async sent(name: string): Promise<AppFile | undefined> {
		try {
			const response = await api("GET", `/agent-files/${encodeURIComponent(name)}`);
			return { name, bytes: new Uint8Array(await response.arrayBuffer()) };
		} catch (error) {
			if (error instanceof ApiError && error.status === 404) return undefined;
			throw error;
		}
	},
	/** Keeps a file for an AI app to fetch. Gives its address. */
	async keep({ name, bytes }: AppFile): Promise<string> {
		const response = await api("POST", "/agent-files", {
			body: new Blob([bytes as Uint8Array<ArrayBuffer>]),
			headers: { "X-File-Name": encodeURIComponent(name) },
		});
		return ((await response.json()) as { address: string }).address;
	},
};
