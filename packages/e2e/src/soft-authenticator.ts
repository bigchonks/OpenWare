import { encodeCbor } from "./cbor.ts";

/** The parts of WebAuthn creation options (PublicKeyCredentialCreationOptionsJSON) it reads. */
export interface CreationOptions {
	challenge: string;
	user: { id: string };
}

/** The part of WebAuthn request options (PublicKeyCredentialRequestOptionsJSON) it reads. */
export interface RequestOptions {
	challenge: string;
}

interface Credential {
	id: Uint8Array;
	keys: CryptoKeyPair;
	userHandle: string;
	counter: number;
}

const ES256 = { name: "ECDSA", namedCurve: "P-256" } as const;

const base64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");

async function sha256(data: Uint8Array): Promise<Uint8Array> {
	return new Uint8Array(await crypto.subtle.digest("SHA-256", data as Uint8Array<ArrayBuffer>));
}

function concat(...parts: Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
	let offset = 0;
	for (const part of parts) {
		out.set(part, offset);
		offset += part.length;
	}
	return out;
}

const uint32 = (value: number) =>
	new Uint8Array([value >>> 24, (value >> 16) & 255, (value >> 8) & 255, value & 255]);

/** WebCrypto signs ECDSA as r || s; WebAuthn wants a DER sequence of two integers. */
function derSignature(raw: Uint8Array): Uint8Array {
	const integer = (bytes: Uint8Array) => {
		let start = 0;
		while (start < bytes.length - 1 && bytes[start] === 0) start++;
		const trimmed = bytes.slice(start);
		const padded = (trimmed[0] ?? 0) & 0x80 ? concat(new Uint8Array([0]), trimmed) : trimmed;
		return concat(new Uint8Array([0x02, padded.length]), padded);
	};
	const body = concat(integer(raw.slice(0, 32)), integer(raw.slice(32)));
	return concat(new Uint8Array([0x30, body.length]), body);
}

/**
 * A software passkey authenticator that runs in Node: it answers the accounts API's WebAuthn
 * options as a browser with a platform passkey would, so tests can sign up and sign in anywhere.
 */
export class SoftAuthenticator {
	readonly credentials: Credential[] = [];
	private readonly rpId: string;
	private readonly origin: string;

	constructor(rpId: string, origin: string) {
		this.rpId = rpId;
		this.origin = origin;
	}

	private clientData(type: string, challenge: string, origin: string): Uint8Array {
		const json = JSON.stringify({ type, challenge, origin, crossOrigin: false });
		return new TextEncoder().encode(json);
	}

	/** A new passkey for the options, as a RegistrationResponseJSON. */
	async create(options: CreationOptions, origin = this.origin) {
		const keys = (await crypto.subtle.generateKey(ES256, true, [
			"sign",
			"verify",
		])) as CryptoKeyPair;
		const raw = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey));
		const id = crypto.getRandomValues(new Uint8Array(16));
		this.credentials.push({ id, keys, userHandle: options.user.id, counter: 0 });
		const coseKey = encodeCbor(
			new Map<number, number | Uint8Array>([
				[1, 2],
				[3, -7],
				[-1, 1],
				[-2, raw.slice(1, 33)],
				[-3, raw.slice(33)],
			]),
		);
		const authData = concat(
			await sha256(new TextEncoder().encode(this.rpId)),
			new Uint8Array([0x45]),
			uint32(0),
			new Uint8Array(16),
			new Uint8Array([0, id.length]),
			id,
			coseKey,
		);
		const attestation = encodeCbor(
			new Map<string, string | Uint8Array | Map<string, string>>([
				["fmt", "none"],
				["attStmt", new Map()],
				["authData", authData],
			]),
		);
		return {
			id: base64url(id),
			rawId: base64url(id),
			type: "public-key" as const,
			response: {
				clientDataJSON: base64url(this.clientData("webauthn.create", options.challenge, origin)),
				attestationObject: base64url(attestation),
				transports: ["internal" as const],
			},
			clientExtensionResults: {},
			authenticatorAttachment: "platform" as const,
		};
	}

	/** A signature with one of its passkeys, as an AuthenticationResponseJSON. */
	async get(options: RequestOptions, credential = this.credentials[0], origin = this.origin) {
		if (credential === undefined) throw new Error("No credential to sign in with");
		credential.counter += 1;
		const authData = concat(
			await sha256(new TextEncoder().encode(this.rpId)),
			new Uint8Array([0x05]),
			uint32(credential.counter),
		);
		const clientData = this.clientData("webauthn.get", options.challenge, origin);
		const signed = concat(authData, await sha256(clientData));
		const raw = new Uint8Array(
			await crypto.subtle.sign(
				{ name: "ECDSA", hash: "SHA-256" },
				credential.keys.privateKey,
				signed as Uint8Array<ArrayBuffer>,
			),
		);
		return {
			id: base64url(credential.id),
			rawId: base64url(credential.id),
			type: "public-key" as const,
			response: {
				clientDataJSON: base64url(clientData),
				authenticatorData: base64url(authData),
				signature: base64url(derSignature(raw)),
				userHandle: credential.userHandle,
			},
			clientExtensionResults: {},
			authenticatorAttachment: "platform" as const,
		};
	}
}
