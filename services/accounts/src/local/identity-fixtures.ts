import { base64url, randomBytes, sha256Hex } from "../crypto.ts";
import { modelFixture } from "./model-fixture.ts";

/** An email the stand-in for the email API was asked to send. */
export interface SentEmail {
	to: string;
	from: unknown;
	subject: string;
	text: string;
	html: string;
}

/** Passwords the stand-in for the breached-password list holds. */
export const BREACHED_PASSWORDS = ["password123", "letmein-breached"];

export const FIXTURE_CLIENT = { id: "openware-test-client", secret: "openware-test-secret" };
export const FIXTURE_MAIL = { accountId: "test-account", apiToken: "test-email-token" };

interface Grant {
	clientId: string;
	redirectUri: string;
	nonce: string;
	challenge: string;
	email: string;
	name: string;
}

const html = (body: string) =>
	new Response(`<!doctype html><html lang="en"><title>Test Google</title><body>${body}`, {
		headers: { "Content-Type": "text/html; charset=utf-8" },
	});

const json = (status: number, body: unknown) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});

const escapeHtml = (text: string) =>
	text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

function encode(value: unknown): string {
	return base64url(new TextEncoder().encode(JSON.stringify(value)));
}

async function sha(algorithm: "SHA-1" | "SHA-256", text: string): Promise<Uint8Array> {
	return new Uint8Array(await crypto.subtle.digest(algorithm, new TextEncoder().encode(text)));
}

const hex = (bytes: Uint8Array) =>
	[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * Stand-ins for what the accounts service calls outside itself, for tests and throwaway stacks:
 * Google sign-in at /google, Cloudflare's email API at /mail, a breached-password list at
 * /breached and the assistant's model at /model. Its Google asks for an address instead of a Google account: the sign-in page is a form.
 * An address that starts with "unverified" comes back as one Google has not verified.
 */
export class IdentityFixtures {
	readonly sent: SentEmail[] = [];
	private readonly grants = new Map<string, Grant>();
	private readonly keyId = base64url(randomBytes(8));
	private readonly keys = crypto.subtle.generateKey(
		{
			name: "RSASSA-PKCS1-v1_5",
			modulusLength: 2048,
			publicExponent: new Uint8Array([1, 0, 1]),
			hash: "SHA-256",
		},
		true,
		["sign", "verify"],
	);
	/** The address the fixtures are served at, which the ID tokens name as their issuer. */
	readonly origin: string;

	constructor(origin: string) {
		this.origin = origin;
	}

	/** The settings that point the accounts service at these fixtures. */
	get vars() {
		return {
			GOOGLE_CLIENT_ID: FIXTURE_CLIENT.id,
			GOOGLE_CLIENT_SECRET: FIXTURE_CLIENT.secret,
			GOOGLE_ENDPOINTS: JSON.stringify({
				issuer: `${this.origin}/google`,
				authorization: `${this.origin}/google/authorize`,
				token: `${this.origin}/google/token`,
				keys: `${this.origin}/google/keys`,
			}),
			EMAIL_ACCOUNT_ID: FIXTURE_MAIL.accountId,
			EMAIL_API_TOKEN: FIXTURE_MAIL.apiToken,
			EMAIL_FROM: "Openware <no-reply@openware.test>",
			EMAIL_API: `${this.origin}/mail`,
			PASSWORD_BREACH_API: `${this.origin}/breached/range`,
		};
	}

	/** The emails sent to an address, oldest first. */
	mailbox(to: string): SentEmail[] {
		return this.sent.filter((email) => email.to === to.toLowerCase());
	}

	private authorize(url: URL): Response {
		const hidden = [...url.searchParams]
			.map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`)
			.join("");
		return html(`<h1>Sign in with test Google</h1>
			<form method="get" action="/google/approve">${hidden}
			<label>Email <input name="email" type="email" required></label>
			<label>Name <input name="name"></label>
			<button type="submit">Continue</button>
			<button type="submit" name="deny" value="1" formnovalidate>Cancel</button></form>`);
	}

	private approve(url: URL): Response {
		const params = url.searchParams;
		const target = new URL(params.get("redirect_uri") ?? "");
		target.searchParams.set("state", params.get("state") ?? "");
		if (params.get("deny") !== null) target.searchParams.set("error", "access_denied");
		else {
			const code = base64url(randomBytes(16));
			this.grants.set(code, {
				clientId: params.get("client_id") ?? "",
				redirectUri: target.origin + target.pathname,
				nonce: params.get("nonce") ?? "",
				challenge: params.get("code_challenge") ?? "",
				email: params.get("email") ?? "",
				name: params.get("name") ?? "",
			});
			target.searchParams.set("code", code);
		}
		return new Response(null, { status: 302, headers: { Location: target.toString() } });
	}

	private async token(request: Request): Promise<Response> {
		const form = new URLSearchParams(await request.text());
		const code = form.get("code") ?? "";
		const grant = this.grants.get(code);
		this.grants.delete(code);
		const refused = (reason: string) => json(400, { error: "invalid_grant", reason });
		if (grant === undefined) return refused("unknown code");
		if (form.get("client_id") !== grant.clientId || grant.clientId !== FIXTURE_CLIENT.id)
			return refused("client");
		if (form.get("client_secret") !== FIXTURE_CLIENT.secret) return refused("secret");
		if (form.get("redirect_uri") !== grant.redirectUri) return refused("redirect_uri");
		const challenge = base64url(await sha("SHA-256", form.get("code_verifier") ?? ""));
		if (challenge !== grant.challenge) return refused("code_verifier");
		const now = Math.floor(Date.now() / 1000);
		const idToken = await this.sign({
			iss: `${this.origin}/google`,
			aud: grant.clientId,
			sub: `g-${(await sha256Hex(grant.email)).slice(0, 20)}`,
			email: grant.email,
			email_verified: !grant.email.startsWith("unverified"),
			...(grant.name === "" ? {} : { name: grant.name }),
			nonce: grant.nonce,
			iat: now,
			exp: now + 300,
		});
		return json(200, { access_token: "unused", token_type: "Bearer", id_token: idToken });
	}

	/** An ID token with these claims, signed with the fixtures' key. */
	async sign(claims: Record<string, unknown>): Promise<string> {
		const signed = `${encode({ alg: "RS256", kid: this.keyId, typ: "JWT" })}.${encode(claims)}`;
		const signature = await crypto.subtle.sign(
			"RSASSA-PKCS1-v1_5",
			(await this.keys).privateKey,
			new TextEncoder().encode(signed),
		);
		return `${signed}.${base64url(new Uint8Array(signature))}`;
	}

	private async publicKeys(): Promise<Response> {
		const key = await crypto.subtle.exportKey("jwk", (await this.keys).publicKey);
		return json(200, { keys: [{ ...key, kid: this.keyId, use: "sig", alg: "RS256" }] });
	}

	private async send(request: Request): Promise<Response> {
		const failure = (status: number, message: string) =>
			json(status, { success: false, errors: [{ code: 10001, message }], result: null });
		if (request.headers.get("Authorization") !== `Bearer ${FIXTURE_MAIL.apiToken}`)
			return failure(401, "email.sending.error.authentication.unauthorized");
		const email = (await request.json()) as SentEmail;
		const complete = [email.to, email.subject, email.text, email.html].every(
			(field) => typeof field === "string" && field !== "",
		);
		if (!complete) return failure(400, "email.sending.error.invalid_request_schema");
		// An address the email service turns down, for tests of a failed send.
		if (email.to.startsWith("bounce")) return failure(400, "email.sending.error.recipient");
		this.sent.push(email);
		return json(200, { success: true, errors: [], result: { message_id: crypto.randomUUID() } });
	}

	private async breachedRange(prefix: string): Promise<Response> {
		const hashes = await Promise.all(
			BREACHED_PASSWORDS.map(async (password) => hex(await sha("SHA-1", password)).toUpperCase()),
		);
		const lines = hashes
			.filter((hash) => hash.startsWith(prefix.toUpperCase()))
			.map((hash) => `${hash.slice(5)}:1200`);
		return new Response([...lines, "0000000000000000000000000000000000A:0"].join("\r\n"));
	}

	/** Answers a request to the fixtures, as their server does. */
	async handle(request: Request): Promise<Response> {
		const url = new URL(request.url);
		const path = url.pathname;
		if (path === "/health") return new Response("ok");
		if (path === "/model/chat/completions") return modelFixture(request);
		if (path === "/google/authorize") return this.authorize(url);
		if (path === "/google/approve") return this.approve(url);
		if (path === "/google/token" && request.method === "POST") return this.token(request);
		if (path === "/google/keys") return this.publicKeys();
		if (path === `/mail/accounts/${FIXTURE_MAIL.accountId}/email/sending/send`)
			return this.send(request);
		if (path === "/mail/messages") return json(200, this.mailbox(url.searchParams.get("to") ?? ""));
		if (path.startsWith("/breached/range/"))
			return this.breachedRange(path.slice("/breached/range/".length));
		return new Response("Not found", { status: 404 });
	}
}
