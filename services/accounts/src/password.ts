import { type ScryptOptions, scrypt, timingSafeEqual } from "node:crypto";
import { base64url, randomBytes } from "./crypto.ts";

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 128;

export interface PasswordCost {
	N: number;
	r: number;
	p: number;
}

/** scrypt with one of the parameter sets OWASP lists: 32 MiB of memory for each hash. */
export const PASSWORD_COST: PasswordCost = { N: 2 ** 15, r: 8, p: 3 };
const KEY_BYTES = 32;

function derive(password: string, salt: Uint8Array, cost: PasswordCost): Promise<Uint8Array> {
	const options: ScryptOptions = { ...cost, maxmem: 256 * cost.N * cost.r };
	return new Promise((resolve, reject) => {
		scrypt(password.normalize("NFKC"), salt, KEY_BYTES, options, (error, key) => {
			if (error === null) resolve(new Uint8Array(key));
			else reject(error);
		});
	});
}

function fromBase64url(text: string): Uint8Array {
	const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
	return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/** The stored form of a password: the scrypt parameters, a new salt and the derived key. */
export async function hashPassword(password: string, cost = PASSWORD_COST): Promise<string> {
	const salt = randomBytes(16);
	const key = await derive(password, salt, cost);
	return ["scrypt", cost.N, cost.r, cost.p, base64url(salt), base64url(key)].join("$");
}

/** Whether `password` is the one `stored` was made from. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const [scheme, n, r, p, salt, key] = stored.split("$");
	if (scheme !== "scrypt" || salt === undefined || key === undefined) return false;
	const expected = fromBase64url(key);
	const cost = { N: Number(n), r: Number(r), p: Number(p) };
	const derived = await derive(password, fromBase64url(salt), cost);
	return derived.length === expected.length && timingSafeEqual(derived, expected);
}

const decoys = new Map<string, Promise<string>>();

/**
 * Spends the time of a password check when there is no password to check, so the time an answer
 * takes does not tell whether an address has an account.
 */
export async function spendPasswordCheck(password: string, cost = PASSWORD_COST): Promise<void> {
	const key = JSON.stringify(cost);
	const decoy = decoys.get(key) ?? hashPassword(base64url(randomBytes(16)), cost);
	decoys.set(key, decoy);
	await verifyPassword(password, await decoy);
}

/**
 * Asks a breached-password list in the Pwned Passwords range format whether it holds the password.
 * Only the first five characters of its SHA-1 leave the service. No answer counts as not listed.
 */
export async function breached(api: string, password: string): Promise<boolean> {
	const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password));
	const hex = [...new Uint8Array(digest)]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("")
		.toUpperCase();
	try {
		const response = await fetch(`${api.replace(/\/$/, "")}/${hex.slice(0, 5)}`, {
			headers: { "Add-Padding": "true" },
			signal: AbortSignal.timeout(2000),
		});
		if (!response.ok) return false;
		const suffix = hex.slice(5);
		return (await response.text()).split("\n").some((line) => {
			const [candidate, count] = line.trim().split(":");
			return candidate === suffix && Number(count) > 0;
		});
	} catch {
		return false;
	}
}
