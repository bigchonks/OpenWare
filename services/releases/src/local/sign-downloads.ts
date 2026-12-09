import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** One file of downloads.json, as packaging writes it (scripts/native-package.sh). */
interface Download {
	os: string;
	arch: string;
	file: string;
	size: number;
	sha256: string;
	signature?: string;
}

export type SignCall = (path: string, init?: RequestInit) => Promise<unknown>;

/** The build folders packaging may have left downloads in, with the id each tool is released as. */
function packaged(root: string): { tool: string; dist: string }[] {
	const tools = existsSync(join(root, "tools"))
		? readdirSync(join(root, "tools")).map((tool) => ({
				tool,
				dist: join(root, "tools", tool, "dist"),
			}))
		: [];
	return [{ tool: "openware", dist: join(root, "apps/desktop/dist") }, ...tools].filter(
		({ dist }) => existsSync(join(dist, "downloads.json")),
	);
}

/**
 * Signs, through the release service, every download in the working tree's build folders that
 * packaging left unsigned, and writes the signatures into its downloads.json. Packaging never
 * holds the private key: the service does. `only` limits it to these tool ids. Does nothing when
 * the service has no signing key. Returns the files signed.
 */
export async function signWorkingTree(
	root: string,
	call: SignCall,
	only?: string[],
): Promise<string[]> {
	const folders = packaged(root).filter(({ tool }) => only === undefined || only.includes(tool));
	const unsigned = folders.filter(({ dist }) =>
		readDownloads(dist).some((download) => download.signature === undefined),
	);
	if (unsigned.length === 0 || !(await hasKey(call))) return [];
	const signed: string[] = [];
	for (const { tool, dist } of unsigned) {
		const version = readFileSync(join(dist, "version.txt"), "utf8").trim();
		const downloads = readDownloads(dist);
		for (const download of downloads) {
			if (download.signature !== undefined) continue;
			const sha256 = createHash("sha256")
				.update(readFileSync(join(dist, download.file)))
				.digest("hex");
			if (sha256 !== download.sha256)
				throw new Error(`${tool}/${download.file} does not match downloads.json`);
			const body = { tool, version, os: download.os, arch: download.arch, sha256 };
			const answer = (await call("/admin/sign", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			})) as { signature: string };
			download.signature = answer.signature;
			signed.push(`${tool}/${download.file}`);
		}
		writeFileSync(join(dist, "downloads.json"), `${JSON.stringify(downloads)}\n`);
	}
	return signed;
}

function readDownloads(dist: string): Download[] {
	const downloads: unknown = JSON.parse(readFileSync(join(dist, "downloads.json"), "utf8"));
	if (!Array.isArray(downloads)) throw new Error(`${dist}/downloads.json is not a list`);
	return downloads as Download[];
}

async function hasKey(call: SignCall): Promise<boolean> {
	try {
		await call("/admin/signing-key");
		return true;
	} catch (error) {
		if (String(error).includes(": 404 ")) return false;
		throw error;
	}
}
