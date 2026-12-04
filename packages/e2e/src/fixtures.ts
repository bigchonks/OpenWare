import { readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

export interface FilePayload {
	name: string;
	mimeType: string;
	buffer: Buffer;
}

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

const TYPES: Record<string, string> = {
	pdf: "application/pdf",
	png: "image/png",
	jpg: "image/jpeg",
	txt: "text/plain",
	zip: "application/zip",
	wav: "audio/wav",
	aiff: "audio/aiff",
	flac: "audio/flac",
	mp3: "audio/mpeg",
	ogg: "audio/ogg",
	opus: "audio/ogg",
	mid: "audio/midi",
};

function payload(path: string): FilePayload {
	const name = basename(path);
	const extension = name.split(".").pop() ?? "";
	return {
		name,
		mimeType: TYPES[extension] ?? "application/octet-stream",
		buffer: readFileSync(path),
	};
}

/** A shared input file from product/fixtures/<project>/, for tests and the browser agent alike. */
export function fixtureFile(project: string, name: string): FilePayload {
	return payload(join(REPO_ROOT, "product/fixtures", project, name));
}

/** The input files the harness chose for this benchmark run, from OPENWARE_BENCH_INPUTS. */
export function benchInputs(): FilePayload[] {
	const paths = JSON.parse(process.env.OPENWARE_BENCH_INPUTS ?? "[]") as string[];
	if (paths.length === 0)
		throw new Error("OPENWARE_BENCH_INPUTS is not set; run through the harness");
	return paths.map(payload);
}
