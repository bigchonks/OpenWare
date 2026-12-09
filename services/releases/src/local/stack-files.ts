import { existsSync, mkdirSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// wrangler reads the token file as dotenv, which gives quotes, `#`, `$`, `\` and spaces a meaning.
const PLAIN_TOKEN = /^[A-Za-z0-9._~+/=-]+$/;

/**
 * Writes the env file wrangler loads for the release service into `stateDir`, readable by this
 * user only, and returns its path. A file left there by an earlier stack is replaced. With a
 * signing key, a PEM private key, the service also signs downloads: the key goes on one line,
 * which the service reads as it reads a PEM's lines.
 */
export function writeTokenFile(stateDir: string, token: string, signingKey?: string): string {
	if (token === "") throw new Error("The release token is empty");
	if (!PLAIN_TOKEN.test(token))
		throw new Error("The release token may only hold letters, digits and . _ ~ + / = -");
	const lines = [`ADMIN_TOKEN=${token}`];
	if (signingKey !== undefined) {
		const key = signingKey.replace(/\s+/g, "").replaceAll("-----BEGINPRIVATEKEY-----", "");
		const body = key.replaceAll("-----ENDPRIVATEKEY-----", "");
		if (!/^[A-Za-z0-9+/=]+$/.test(body))
			throw new Error("The signing key must be a PEM private key");
		lines.push(`UPDATE_SIGNING_KEY=-----BEGIN PRIVATE KEY-----${body}-----END PRIVATE KEY-----`);
	}
	const file = resolve(stateDir, "release-service.env");
	mkdirSync(stateDir, { recursive: true });
	// The mode applies only to a file that is created.
	rmSync(file, { force: true });
	writeFileSync(file, `${lines.join("\n")}\n`, { mode: 0o600 });
	return file;
}

/**
 * Renews the age of the Workers' temporary bundle folders in each package. Every wrangler command
 * started in one of these packages removes the folders there that were last changed over a day
 * ago, which would take the bundles from under a stack that has run for longer and leave its
 * Workers hanging.
 */
export function renewBundleFolders(packageDirs: string[], now: Date): void {
	for (const packageDir of packageDirs) {
		const folders = resolve(packageDir, ".wrangler/tmp");
		if (!existsSync(folders)) continue;
		for (const folder of readdirSync(folders)) {
			try {
				utimesSync(resolve(folders, folder), now, now);
			} catch {
				// removed since it was listed
			}
		}
	}
}
