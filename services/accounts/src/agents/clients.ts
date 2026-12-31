import { HttpError } from "../http.ts";

// AI apps that ask to be let in, as OAuth clients. One is known by the address of a document about it
// (Client ID Metadata Documents), or by an id we gave it, which holds what it told us of itself:
// nothing about it is kept until a person lets it in.

export interface AgentClient {
	name: string;
	redirects: string[];
}

const NAME = 60;
const ADDRESS = 500;
const MOST_REDIRECTS = 10;
const METADATA_BYTES = 32 * 1024;
const METADATA_MS = 5_000;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

const refused = (message: string) => new HttpError(400, "INVALID_CLIENT", message);

const isLoopback = (url: URL): boolean => url.protocol === "http:" && LOOPBACK.has(url.hostname);

function redirectUrl(value: unknown): URL | undefined {
	if (typeof value !== "string" || value.length > ADDRESS || !URL.canParse(value)) return undefined;
	const url = new URL(value);
	const good =
		(url.protocol === "https:" || isLoopback(url)) && url.hash === "" && url.username === "";
	return good ? url : undefined;
}

/** What a client says of itself, or a refusal. */
export function readClient(value: unknown): AgentClient {
	const { client_name: name, redirect_uris: redirects } = (value ?? {}) as Record<string, unknown>;
	if (!Array.isArray(redirects) || redirects.length === 0 || redirects.length > MOST_REDIRECTS)
		throw refused("redirect_uris has to list 1 to 10 addresses");
	if (!redirects.every((redirect) => redirectUrl(redirect) !== undefined))
		throw refused("A redirect address has to be https, or http on this computer");
	const plain =
		typeof name === "string" ? name.replaceAll(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ") : "";
	const shown = [...plain.replaceAll(/\s+/g, " ").trim()].slice(0, NAME).join("");
	return { name: shown === "" ? "An AI app" : shown, redirects: redirects as string[] };
}

const bytesOf = (text: string) => new TextEncoder().encode(text);
const encoded = (text: string) =>
	btoa(String.fromCharCode(...bytesOf(text)))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replaceAll("=", "");

/** The id for a client that registers itself: what it said, so there is nothing to keep. */
export const clientId = ({ name, redirects }: AgentClient): string =>
	`app.${encoded(JSON.stringify({ client_name: name, redirect_uris: redirects }))}`;

function fromId(id: string): AgentClient {
	try {
		const text = atob(id.slice("app.".length).replaceAll("-", "+").replaceAll("_", "/"));
		const bytes = Uint8Array.from(text, (letter) => letter.charCodeAt(0));
		return readClient(JSON.parse(new TextDecoder().decode(bytes)));
	} catch {
		throw refused("Unknown client");
	}
}

async function fromAddress(address: URL): Promise<AgentClient> {
	const signal = AbortSignal.timeout(METADATA_MS);
	const response = await fetch(address, {
		headers: { Accept: "application/json" },
		redirect: "manual",
		signal,
	}).catch(() => undefined);
	if (response?.status !== 200) throw refused("The app's description could not be read");
	const text = await response.text();
	if (text.length > METADATA_BYTES) throw refused("The app's description is too long");
	let about: unknown;
	try {
		about = JSON.parse(text);
	} catch {
		throw refused("The app's description is not JSON");
	}
	if ((about as { client_id?: unknown } | null)?.client_id !== address.href)
		throw refused("The app's description is of another app");
	return readClient(about);
}

/** Who an id stands for. */
export async function clientOf(id: string): Promise<AgentClient> {
	if (id.startsWith("app.")) return fromId(id);
	const address = URL.canParse(id) ? new URL(id) : undefined;
	const named = address?.protocol === "https:" && address.pathname !== "/" && address.href === id;
	if (address === undefined || !named || !address.hostname.includes("."))
		throw refused("Unknown client");
	return fromAddress(address);
}

/**
 * Whether the client may be answered at an address: one it named. On the person's own computer any
 * port will do, as the app takes a free one (RFC 8252).
 */
export function mayAnswerAt({ redirects }: AgentClient, address: string): boolean {
	const asked = redirectUrl(address);
	if (asked === undefined) return false;
	return redirects.some((redirect) => {
		if (redirect === address) return true;
		const known = new URL(redirect);
		return (
			isLoopback(known) &&
			isLoopback(asked) &&
			known.hostname === asked.hostname &&
			known.pathname === asked.pathname &&
			known.search === asked.search
		);
	});
}

/** Where the person is sent back to: null for their own computer. */
export function answersTo(address: string): string | null {
	const url = new URL(address);
	return isLoopback(url) ? null : url.host;
}
