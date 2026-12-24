import { buildId, byPath, type FileDigest, isBuildPath } from "@openware/platform/build-id";
import {
	BUILD_ID,
	COMMIT,
	type Environment,
	isEnvironment,
	RELEASE_ID,
	type Release,
	TOOL_ID,
	type ToolRelease,
	toolListProblems,
} from "@openware/platform/release";
import {
	changedTools,
	promote,
	publishStaging,
	Refusal,
	rollback,
	scheduleProblem,
} from "./operations.ts";
import { type Review, reviewFrom, reviewProblem } from "./reviews.ts";
import { signingRequest, type UpdateSigner } from "./signing.ts";
import type { ReleaseStore, Schedule } from "./store.ts";

const MAX_BUILD_FILES = 2000;
const SHA256 = /^[0-9a-f]{64}$/;
const HISTORY_SHOWN = 20;

export interface AdminContext {
	store: ReleaseStore;
	token: string | undefined;
	now: () => Date;
	/** Signs downloads, when a signing key is set. */
	signer?: () => Promise<UpdateSigner | undefined>;
	/** The accounts service, which keeps the assistant's settings and the credits of each plan. */
	accounts?: (request: Request) => Promise<Response>;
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

/** Stores one file of a build. The bytes stream into storage, so a file of any size fits. */
async function putBuildFile(
	context: AdminContext,
	request: Request,
	file: { tool: string; build: string; path: string },
): Promise<Response> {
	if (!isBuildPath(file.path)) throw new Refusal(400, `${file.path} is not an allowed build path`);
	const sha256 = new URL(request.url).searchParams.get("sha256") ?? "";
	if (!SHA256.test(sha256)) throw new Refusal(400, "sha256 must be the file's SHA-256");
	if (await context.store.hasBuild(file.tool, file.build)) return json(200, { created: false });
	const stored = await context.store.putBuildFile(file, request.body ?? new Uint8Array(0), sha256);
	if (!stored) throw new Refusal(400, `${file.path} does not hash to ${sha256}`);
	return json(201, { created: true });
}

function isFileDigest(value: unknown): value is FileDigest {
	const { path, sha256, size } = (value ?? {}) as Partial<Record<keyof FileDigest, unknown>>;
	return (
		typeof path === "string" &&
		isBuildPath(path) &&
		typeof sha256 === "string" &&
		SHA256.test(sha256) &&
		Number.isSafeInteger(size)
	);
}

async function listedFiles(request: Request): Promise<FileDigest[]> {
	const { files } = await readBody(request);
	if (!Array.isArray(files) || !files.every(isFileDigest))
		throw new Refusal(400, "files must list each file's path, sha256 and size");
	if (files.length === 0 || files.length > MAX_BUILD_FILES)
		throw new Refusal(400, `A build has 1 to ${MAX_BUILD_FILES} files`);
	if (new Set(files.map((file) => file.path)).size !== files.length)
		throw new Refusal(400, "File paths repeat");
	return files.map(({ path, sha256, size }) => ({ path, sha256, size })).sort(byPath);
}

/** Makes a build exist once every file it lists is stored. */
async function putBuild(context: AdminContext, request: Request, tool: string, build: string) {
	if (await context.store.hasBuild(tool, build)) return json(200, { created: false });
	const files = await listedFiles(request);
	const actual = await buildId(files);
	if (actual !== build) throw new Refusal(400, `The files hash to ${actual}, not ${build}`);
	const missing = await context.store.missingFiles(tool, build, files);
	if (missing.length > 0) throw new Refusal(409, `Not uploaded: ${missing.join(", ")}`);
	await context.store.putBuildRecord(tool, build, {
		created_at: context.now().toISOString(),
		files,
	});
	return json(201, { created: true });
}

async function build(context: AdminContext, request: Request, path: string[]) {
	const [tool = "", id = "", folder, ...file] = path;
	if (!TOOL_ID.test(tool) || !BUILD_ID.test(id)) throw new Refusal(404, "Unknown build");
	if (folder !== undefined) {
		if (folder !== "files" || request.method !== "PUT")
			throw new Refusal(404, "Unknown admin endpoint");
		return putBuildFile(context, request, { tool, build: id, path: file.join("/") });
	}
	if (request.method === "PUT") return putBuild(context, request, tool, id);
	const record = await context.store.buildRecord(tool, id);
	if (record === null) throw new Refusal(404, "Unknown build");
	return json(200, record);
}

/** The review of each staging build production does not serve, by tool id: null until one is stored. */
async function pendingReviews(
	store: ReleaseStore,
	staging: Release | null,
	production: Release | null,
): Promise<Record<string, Review | null>> {
	const changed = changedTools(staging?.tools ?? [], production?.tools ?? []);
	const reviews = await Promise.all(changed.map((tool) => store.review(tool.id, tool.build)));
	return Object.fromEntries(changed.map((tool, index) => [tool.id, reviews[index] ?? null]));
}

async function state(context: AdminContext): Promise<Response> {
	const { store } = context;
	const now = context.now();
	const environment = async (name: Environment) => {
		const [current, history] = await Promise.all([
			store.current(name),
			store.latest(name, HISTORY_SHOWN, now),
		]);
		return { current, history };
	};
	const [staging, production, schedule, lastPromoted, disabledTools, held] = await Promise.all([
		environment("staging"),
		environment("production"),
		store.schedule(),
		store.lastPromoted(),
		store.disabledTools(),
		store.held(),
	]);
	return json(200, {
		environments: { staging, production },
		schedule,
		last_promoted: lastPromoted,
		disabled_tools: disabledTools,
		reviews: await pendingReviews(store, staging.current, production.current),
		held,
	});
}

async function putReview(context: AdminContext, request: Request, path: string[]) {
	const [tool = "", build = ""] = path;
	if (!TOOL_ID.test(tool)) throw new Refusal(400, "tool must be a tool id");
	if (!BUILD_ID.test(build)) throw new Refusal(400, "build must be a build id");
	if (path.length > 2) throw new Refusal(404, "Unknown admin endpoint");
	const body = await readBody(request);
	const problem = reviewProblem(body);
	if (problem !== null) throw new Refusal(400, problem);
	const review = reviewFrom(tool, build, body, context.now());
	await context.store.saveReview(review);
	return json(200, { review });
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

async function configuredSigner(context: AdminContext): Promise<UpdateSigner> {
	const signer = await context.signer?.();
	if (signer === undefined) throw new Refusal(404, "No signing key is set");
	return signer;
}

/** Signs one download. Each signature is logged, so every one the key ever made can be traced. */
async function sign(context: AdminContext, request: Request): Promise<Response> {
	const signer = await configuredSigner(context);
	const download = signingRequest(await readBody(request));
	const signature = await signer.sign(download);
	console.log(`signed ${download.tool} ${download.version} ${download.os} ${download.sha256}`);
	return json(200, { signature });
}

/** Reads or changes a setting the accounts service keeps, which answers for itself. */
async function accountSetting(
	name: string,
	context: AdminContext,
	request: Request,
): Promise<Response> {
	if (context.accounts === undefined) throw new Refusal(404, "No accounts service is connected");
	const changes = request.method === "PUT";
	const answer = await context.accounts(
		new Request(`https://accounts.internal/internal/${name}`, {
			method: request.method,
			...(changes
				? { headers: { "Content-Type": "application/json" }, body: await request.text() }
				: {}),
		}),
	);
	const body = (await answer.json().catch(() => {
		throw new Refusal(503, "The accounts service did not answer");
	})) as { error?: { message?: string } };
	if (!answer.ok) throw new Refusal(answer.status, body.error?.message ?? "The change was refused");
	return json(200, body);
}

type Endpoint = (context: AdminContext, request: Request, rest: string[]) => Promise<Response>;

const assistant: Endpoint = (context, request) => accountSetting("assistant", context, request);
const credits: Endpoint = (context, request) => accountSetting("credits", context, request);

/** Each endpoint under /admin/, by its first path segment and method. */
const ENDPOINTS: Record<string, Partial<Record<string, Endpoint>>> = {
	assistant: { GET: assistant, PUT: assistant, DELETE: assistant },
	credits: { GET: credits, PUT: credits },
	builds: { GET: build, HEAD: build, PUT: build },
	state: { GET: (context) => state(context) },
	releases: { POST: (context, request) => release(context, request) },
	promote: {
		POST: (context) =>
			promote(context.store, context.now(), false).then((outcome) => json(200, outcome)),
	},
	environments: {
		POST: (context, request, rest) =>
			rest[1] === "rollback"
				? rollBack(context, request, rest[0] ?? "")
				: Promise.reject(new Refusal(404, "Unknown admin endpoint")),
	},
	disabled: { PUT: (context, request) => disabled(context, request) },
	reviews: { PUT: putReview },
	schedule: { PUT: (context, request) => schedule(context, request) },
	sign: { POST: (context, request) => sign(context, request) },
	"signing-key": {
		GET: (context) =>
			configuredSigner(context).then((signer) => json(200, { public_key: signer.publicKey })),
	},
};

function route(context: AdminContext, request: Request, path: string[]): Promise<Response> {
	const [section = "", ...rest] = path;
	const endpoint = ENDPOINTS[section]?.[request.method];
	if (endpoint === undefined) throw new Refusal(404, "Unknown admin endpoint");
	return endpoint(context, request, rest);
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
