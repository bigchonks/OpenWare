import { TOOL_ID } from "@openware/platform/release";
import { Refusal } from "./operations.ts";

/** One download to sign: which tool, version and system the file is, and its SHA-256. */
export interface SigningRequest {
	tool: string;
	version: string;
	os: "windows" | "linux";
	arch: "x86_64";
	sha256: string;
}

const VERSION = /^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const SYSTEMS = ["windows", "linux"];

/**
 * What an installed app checks before it installs an update: that this file is this version of
 * this tool for this system (packages/native-sdk). Signing it is the only use of the key.
 */
export function updateMessage(request: SigningRequest): string {
	const { tool, version, os, arch, sha256 } = request;
	return `openware-update-v1\n${tool}\n${version}\n${os}\n${arch}\n${sha256}\n`;
}

/** The request in a body, or a refusal that says which field is wrong. */
export function signingRequest(body: Record<string, unknown>): SigningRequest {
	const { tool, version, os, arch, sha256 } = body;
	if (typeof tool !== "string" || !TOOL_ID.test(tool))
		throw new Refusal(400, "tool is not a tool id");
	if (typeof version !== "string" || !VERSION.test(version))
		throw new Refusal(400, "version must be major.minor.patch");
	if (typeof os !== "string" || !SYSTEMS.includes(os))
		throw new Refusal(400, "os must be windows or linux");
	if (arch !== "x86_64") throw new Refusal(400, "arch must be x86_64");
	if (typeof sha256 !== "string" || !SHA256.test(sha256))
		throw new Refusal(400, "sha256 must be 64 lowercase hex digits");
	return { tool, version, os: os as SigningRequest["os"], arch, sha256 };
}

const hex = (bytes: ArrayBuffer | Uint8Array) =>
	[...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

function pemBody(pem: string): Uint8Array<ArrayBuffer> {
	const match = /-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/.exec(pem);
	if (match?.[1] === undefined) throw new Error("The signing key must be a PEM private key");
	return Uint8Array.from(atob(match[1].replace(/\s+/g, "")), (char) => char.charCodeAt(0));
}

/** Signs downloads with the Ed25519 key in UPDATE_SIGNING_KEY, which never leaves the Worker. */
export class UpdateSigner {
	private readonly key: CryptoKey;
	/** The public half as 64 hex digits: what packaging compiles into each program. */
	readonly publicKey: string;

	private constructor(key: CryptoKey, publicKey: string) {
		this.key = key;
		this.publicKey = publicKey;
	}

	static async fromPem(pem: string): Promise<UpdateSigner> {
		const der = pemBody(pem);
		const jwk = (await crypto.subtle.exportKey(
			"jwk",
			await crypto.subtle.importKey("pkcs8", der, { name: "Ed25519" }, true, ["sign"]),
		)) as JsonWebKey;
		if (jwk.crv !== "Ed25519" || jwk.x === undefined)
			throw new Error("The signing key must be an Ed25519 key");
		const key = await crypto.subtle.importKey("pkcs8", der, { name: "Ed25519" }, false, ["sign"]);
		const raw = Uint8Array.from(atob(jwk.x.replace(/-/g, "+").replace(/_/g, "/")), (char) =>
			char.charCodeAt(0),
		);
		return new UpdateSigner(key, hex(raw));
	}

	async sign(request: SigningRequest): Promise<string> {
		const message = new TextEncoder().encode(updateMessage(request));
		return hex(await crypto.subtle.sign({ name: "Ed25519" }, this.key, message));
	}
}
