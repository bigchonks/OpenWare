import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { MemoryBucket } from "@openware/platform/testing";
import { describe, expect, it } from "vitest";
import { handleAdmin } from "../src/admin.ts";
import { UpdateSigner, updateMessage } from "../src/signing.ts";
import { ReleaseStore } from "../src/store.ts";
import { TOKEN } from "./helpers.ts";

const { privateKey } = generateKeyPairSync("ed25519");
const PEM = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
const PUBLIC_HEX = createPublicKey(privateKey)
	.export({ format: "der", type: "spki" })
	.subarray(-32)
	.toString("hex");
const DOWNLOAD = {
	tool: "audio-editor-native",
	version: "0.1.47",
	os: "windows",
	arch: "x86_64",
	sha256: "ab".repeat(32),
} as const;

function call(path: string, body: unknown, signer: UpdateSigner | undefined, token = TOKEN) {
	const request = new Request(`http://x${path}`, {
		method: body === undefined ? "GET" : "POST",
		headers: { Authorization: `Bearer ${token}` },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
	return handleAdmin(
		{
			store: new ReleaseStore(new MemoryBucket()),
			token: TOKEN,
			now: () => new Date(),
			signer: async () => signer,
		},
		request,
	);
}

describe("update signing", () => {
	it("signs the text an installed app checks, so the public key verifies it", async () => {
		const signer = await UpdateSigner.fromPem(PEM);
		expect(signer.publicKey).toBe(PUBLIC_HEX);
		const oneLine = await UpdateSigner.fromPem(PEM.replace(/\n/g, ""));
		expect(oneLine.publicKey, "as the local stack's env file holds it").toBe(PUBLIC_HEX);
		const response = await call("/admin/sign", DOWNLOAD, signer);
		expect(response.status).toBe(200);
		const { signature } = (await response.json()) as { signature: string };
		expect(signature).toMatch(/^[0-9a-f]{128}$/);
		expect(updateMessage(DOWNLOAD)).toBe(
			`openware-update-v1\naudio-editor-native\n0.1.47\nwindows\nx86_64\n${"ab".repeat(32)}\n`,
		);
		const message = Buffer.from(updateMessage(DOWNLOAD));
		expect(verify(null, message, createPublicKey(privateKey), Buffer.from(signature, "hex"))).toBe(
			true,
		);
	});

	it("gives the public key, and refuses without a key, a token or a well-formed download", async () => {
		const signer = await UpdateSigner.fromPem(PEM);
		const key = await call("/admin/signing-key", undefined, signer);
		expect(await key.json()).toEqual({ public_key: PUBLIC_HEX });
		expect((await call("/admin/sign", DOWNLOAD, undefined)).status).toBe(404);
		expect((await call("/admin/sign", DOWNLOAD, signer, "wrong")).status).toBe(401);
		for (const wrong of [
			{ tool: "../x" },
			{ version: "1.2" },
			{ os: "macos" },
			{ arch: "arm64" },
			{ sha256: "AB".repeat(32) },
		]) {
			const answer = await call("/admin/sign", { ...DOWNLOAD, ...wrong }, signer);
			expect(answer.status, JSON.stringify(wrong)).toBe(400);
		}
	});

	it("refuses a key that is no Ed25519 private key", async () => {
		const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
		await expect(
			UpdateSigner.fromPem(rsa.export({ format: "pem", type: "pkcs8" }).toString()),
		).rejects.toThrow();
		await expect(UpdateSigner.fromPem("not a key")).rejects.toThrow(/PEM private key/);
	});
});
