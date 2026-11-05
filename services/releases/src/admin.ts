import { type BuildFile, buildId, digestFiles, isBuildPath } from "@suite/platform/build-id";
import {
	BUILD_ID,
	COMMIT,
	ENVIRONMENTS,
	isEnvironment,
	RELEASE_ID,
	TOOL_ID,
	type ToolRelease,
	toolListProblems,
} from "@suite/platform/release";
import { promote, publishStaging, Refusal, rollback, scheduleProblem } from "./operations.ts";
import type { ReleaseStore, Schedule } from "./store.ts";

export const MAX_BUILD_BYTES = 64 * 1024 * 1024;
const MAX_BUILD_FILES = 2000;
const HISTORY_SHOWN = 20;

export interface AdminContext {
	store: ReleaseStore;
	token: string | undefined;
	now: () => Date;
}

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
	});
}

async function digest(value: string): Promise<Uint8Array> {
	return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

/** Compares SHA-256 digests, so the comparison takes the same time whatever the token. */
async function authorized(request: Request, token: string): Promise<boolean> {
	const given = await digest(request.headers.get("Authorization") ?? "");
	const expected = await digest(`Bearer ${token}`);
	return (
		given.reduce((difference, byte, index) => difference | (byte ^ (expected[index] ?? 0)), 0) === 0
	);
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
	try {
		const body: unknown = await request.json();
		if (typeof body === "object" && body !== null) return body as Record<string, unknown>;
	} catch {
		// answered below
	}
	throw new Refusal(400, "The body must be a JSON object");
}

async function uploadedFiles(request: Request): Promise<BuildFile[]> {
	const length = Number(request.headers.get("Content-Length") ?? "0");
	if (length > MAX_BUILD_BYTES) throw new Refusal(413, "The build is too large");
	const form = await request.formData().catch(() => {
		throw new Refusal(400, "The body must be multipart/form-data");
	});
	const files: BuildFile[] = [];
	for (const [path, value] of form.entries()) {
		if (typeof value === "string") throw new Refusal(400, `${path} is not a file`);
		if (!isBuildPath(path)) throw new Refusal(400, `${path} is not an allowed build path`);
		files.push({ path, data: new Uint8Array(await value.arrayBuffer()) });
	}
	if (files.length === 0 || files.length > MAX_BUILD_FILES)
		throw new Refusal(400, `A build has 1 to ${MAX_BUILD_FILES} files`);
	if (new Set(files.map((file) => file.path)).size !== files.length)
		throw new Refusal(400, "File paths repeat");
	return files;
}

async function putBuild(context: AdminContext, request: Request, tool: string, build: string) {
	if (await context.store.hasBuild(tool, build)) return json(200, { created: false });
	const files = await uploadedFiles(request);
	const digests = await digestFiles(files);
	const actual = await buildId(digests);
	if (actual !== build) throw new Refusal(400, `The files hash to ${actual}, not ${build}`);
	await context.store.putBuild(tool, build, files, {
		created_at: context.now().toISOString(),
		files: digests,
	});
	return json(201, { created: true });
}

async function build(context: AdminContext, request: Request, path: string[]) {
	const [tool = "", id = ""] = path;
	if (!TOOL_ID.test(tool) || !BUILD_ID.test(id)) throw new Refusal(404, "Unknown build");
	if (request.method === "PUT") return putBuild(context, request, tool, id);
	const record = await context.store.buildRecord(tool, id);
	if (record === null) throw new Refusal(404, "Unknown build");
	return json(200, record);
}

async function state(context: AdminContext): Promise<Response> {
	const { store } = context;
	const environments: Record<string, unknown> = {};
	for (const environment of ENVIRONMENTS) {
		environments[environment] = {
			current: await store.current(environment),
			history: (await store.history(environment)).slice(-HISTORY_SHOWN).reverse(),
		};
	}
	return json(200, {
		environments,
		schedule: await store.schedule(),
		last_promoted: await store.lastPromoted(),
		disabled_tools: await store.disabledTools(),
	});
}

async function release(context: AdminContext, request: Request): Promise<Response> {
	const body = await readBody(request);
	if (typeof body.commit !== "string" || !COMMIT.test(body.commit))
		throw new Refusal(400, "commit must be a full commit hash");
	const problems = toolListProblems(body.tools);
	if (problems.length > 0) throw new Refusal(400, problems.join("; "));
	const tools = body.tools as ToolRelease[];
	const outcome = await publishStaging(context.store, body.commit, tools, context.now());
	return json(outcome.created ? 201 : 200, outcome);
}

async function rollBack(context: AdminContext, request: Request, environment: string) {
	if (!isEnvironment(environment)) throw new Refusal(404, "Unknown environment");
	const { release: target } = await readBody(request);
	if (target !== undefined && (typeof target !== "string" || !RELEASE_ID.test(target)))
		throw new Refusal(400, "release must be a release id");
	return json(200, { release: await rollback(context.store, environment, target) });
}

async function disabled(context: AdminContext, request: Request): Promise<Response> {
	const { tools } = await readBody(request);
	const valid =
		Array.isArray(tools) && tools.every((tool) => typeof tool === "string" && TOOL_ID.test(tool));
	if (!valid) throw new Refusal(400, "tools must list tool ids");
	await context.store.setDisabledTools(tools as string[]);
	return json(200, { disabled_tools: await context.store.disabledTools() });
}

async function schedule(context: AdminContext, request: Request): Promise<Response> {
	const body = await readBody(request);
	const problem = scheduleProblem(body);
	if (problem !== null) throw new Refusal(400, problem);
	await context.store.setSchedule(body as unknown as Schedule);
	return json(200, { schedule: await context.store.schedule() });
}

function route(context: AdminContext, request: Request, path: string[]): Promise<Response> {
	const [section, ...rest] = path;
	const method = request.method;
	if (section === "builds" && ["GET", "HEAD", "PUT"].includes(method))
		return build(context, request, rest);
	if (section === "state" && method === "GET") return state(context);
	if (section === "releases" && method === "POST") return release(context, request);
	if (section === "promote" && method === "POST")
		return promote(context.store, context.now(), false).then((outcome) => json(200, outcome));
	if (section === "environments" && rest[1] === "rollback" && method === "POST")
		return rollBack(context, request, rest[0] ?? "");
	if (section === "disabled" && method === "PUT") return disabled(context, request);
	if (section === "schedule" && method === "PUT") return schedule(context, request);
	throw new Refusal(404, "Unknown admin endpoint");
}

/** The release API under /admin/, behind the ADMIN_TOKEN bearer token. */
export async function handleAdmin(context: AdminContext, request: Request): Promise<Response> {
	if (context.token === undefined || context.token === "")
		return json(404, { error: "The admin API is not configured" });
	if (!(await authorized(request, context.token))) return json(401, { error: "Unauthorized" });
	const path = new URL(request.url).pathname.split("/").filter(Boolean).slice(1);
	try {
		return await route(context, request, path);
	} catch (error) {
		if (error instanceof Refusal) return json(error.status, { error: error.message });
		throw error;
	}
}
