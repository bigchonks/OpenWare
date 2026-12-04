const BASE32 = "ABCDEFGHJKMNPQRSTVWXYZ0123456789";

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
	return crypto.getRandomValues(new Uint8Array(length));
}

export function base64url(bytes: Uint8Array): string {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function sha256Hex(text: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A session token: 32 random bytes. */
export function newToken(): string {
	return base64url(randomBytes(32));
}

/** A recovery code: 16 characters of 32 symbols (80 bits), grouped as XXXX-XXXX-XXXX-XXXX. */
export function newRecoveryCode(): string {
	const symbols = [...randomBytes(16)].map((byte) => BASE32[byte % 32]).join("");
	return symbols.match(/.{4}/g)?.join("-") ?? symbols;
}

/** Recovery codes compare without case, dashes or spaces, and confusable letters fold to digits. */
export function normalizeRecoveryCode(code: string): string {
	const folded = code.toUpperCase().replaceAll("O", "0").replaceAll(/[IL]/g, "1");
	return folded.replaceAll(/[^A-Z0-9]/g, "");
}

/** A code to send by email: 6 digits, each value as likely as any other. */
export function newEmailCode(): string {
	const values = new Uint32Array(1);
	const limit = 4_294_000_000;
	do crypto.getRandomValues(values);
	while ((values[0] as number) >= limit);
	return String((values[0] as number) % 1_000_000).padStart(6, "0");
}
