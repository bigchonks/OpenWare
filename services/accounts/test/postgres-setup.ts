import { execFileSync } from "node:child_process";
import postgres from "postgres";
import type { TestProject } from "vitest/node";

const IMAGE = "postgres:17-alpine";

/** Starts a throwaway Postgres for the run and passes its URL to the tests. */
export default async function setup(project: TestProject) {
	const name = `openware-accounts-test-${process.pid}`;
	execFileSync("docker", [
		"run",
		"--detach",
		"--rm",
		"--name",
		name,
		"--publish",
		"127.0.0.1::5432",
		"--env",
		"POSTGRES_PASSWORD=test",
		"--tmpfs",
		"/var/lib/postgresql/data",
		IMAGE,
	]);
	const remove = () => {
		execFileSync("docker", ["rm", "--force", name]);
	};
	try {
		project.provide("postgresUrl", await ready(name));
	} catch (error) {
		// Vitest only runs a teardown that setup returned, so a failed start removes the container.
		try {
			remove();
		} catch {
			// The start-up error is the one to report.
		}
		throw error;
	}
	return remove;
}

/** The container's URL, once its Postgres accepts connections. */
async function ready(name: string): Promise<string> {
	const port = execFileSync("docker", ["port", name, "5432/tcp"])
		.toString()
		.trim()
		.split(":")
		.at(-1);
	const url = `postgres://postgres:test@127.0.0.1:${port}/postgres`;
	const deadline = Date.now() + 60_000;
	for (;;) {
		const sql = postgres(url, { max: 1, onnotice: () => {} });
		try {
			await sql`SELECT 1`;
			await sql.end();
			return url;
		} catch (error) {
			await sql.end();
			if (Date.now() > deadline) throw error;
			await new Promise((resolve) => setTimeout(resolve, 500));
		}
	}
}

declare module "vitest" {
	export interface ProvidedContext {
		postgresUrl: string;
	}
}
