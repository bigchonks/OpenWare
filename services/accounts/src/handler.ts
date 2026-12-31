import { type EnvironmentConfig, environmentForShell } from "@openware/platform/environments";
import { DATA_ROUTES } from "./account-data.ts";
import { AGENT_ROUTES, agentRequest } from "./agents/routes.ts";
import { APP_ROUTES, FROM_THE_APP } from "./app-auth.ts";
import { assistant } from "./assistant.ts";
import { requestOrigin } from "./config.ts";
import {
	type AccountsContext,
	bearer,
	currentToken,
	currentUser,
	limited,
	publicUser,
	type Route,
	sessionStarted,
	signedIn,
} from "./context.ts";
import { creditsOf } from "./credits.ts";
import { EMAIL_ROUTES } from "./email-auth.ts";
import { FOLDER_ROUTES, folderField, withFolders } from "./folders.ts";
import { GOOGLE_ROUTES } from "./google-auth.ts";
import {
	errorResponse,
	FILE_HEADERS,
	HttpError,
	json,
	readJson,
	sessionCookie,
	stringField,
} from "./http.ts";
import { SHARING_ROUTES } from "./sharing.ts";
import { FILE_LIMIT, type FileRecord, STORAGE_LIMIT } from "./store.ts";
import { fileContents, overLimit, storageFull } from "./uploads.ts";
import { fileName } from "./user-files.ts";
import { WORK_SESSION_ROUTES } from "./work-sessions.ts";

const TOO_MANY = `An account can hold ${FILE_LIMIT.toLocaleString("en-US")} cloud files`;
const EVENT_NAME = /^[a-z][a-z0-9_]*$/;
const MIME_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,127}$/;
/** The kind of request a path is, for those limited by address. */
function addressLimited(path: string): "auth" | "telemetry" | null {
	const signsIn = path.startsWith("/api/auth/") || /^\/api\/agents\/(token|register)$/.test(path);
	if (signsIn) return "auth";
	return path === "/api/telemetry" ? "telemetry" : null;
}

/**
 * Signing up, signing in and usage events need no session, so they are limited for each address
 * and kind of request. A request without CF-Connecting-IP, which Cloudflare adds, is not limited.
 */
async function limitedByAddress(context: AccountsContext, request: Request): Promise<void> {
	const kind = addressLimited(new URL(request.url).pathname);
	const address = request.headers.get("CF-Connecting-IP");
	if (kind !== null && address !== null) await limited(context, `${kind}:${address}`);
}

function cloudFile(file: FileRecord) {
	return {
		id: file.id,
		name: file.name,
		type: file.type,
		size: file.size,
		modifiedAt: file.modifiedAt,
		folder: file.folder,
	};
}

/**
 * The bridge's accept rules, which the shell applies to `files.open`: extensions (".pdf"), types
 * and type families ("image/*"), ignoring case.
 */
function matches(file: FileRecord, accept: string[]): boolean {
	if (accept.length === 0) return true;
	const name = file.name.toLowerCase();
	const type = file.type.toLowerCase();
	return accept.some((entry) => {
		const wanted = entry.toLowerCase();
		if (wanted.startsWith(".")) return name.endsWith(wanted);
		if (wanted.endsWith("/*")) return type.startsWith(wanted.slice(0, -1));
		return type === wanted;
	});
}

async function me(context: AccountsContext, request: Request): Promise<Response> {
	const token = currentToken(context, request);
	const user = await currentUser(context, request);
	// What the service is set up for, so the shell offers only the ways to sign in that work.
	const methods = { email: context.mail !== undefined, google: context.google !== undefined };
	const on = ((await context.owner?.assistant.current()) ?? null) !== null;
	const live = context.rooms !== undefined;
	const agents = context.hubs !== undefined;
	if (token === undefined || user === null)
		return json(200, { user: null, methods, assistant: on, live, agents });
	const body = {
		user: publicUser(user),
		live,
		agents,
		methods,
		assistant: on,
		storage: { used: user.storageUsed, limit: STORAGE_LIMIT },
		credits: await creditsOf(context, user),
		email: user.email,
		hasPassword: user.hasPassword,
		google: await context.store.identityEmail(user.id, "google"),
	};
	// The shell asks who is signed in on every page load, so this is where a session in use renews.
	const renewed = await context.store.renewSession(token);
	// The Openware app keeps its token itself, so only a browser is sent its cookie again.
	return renewed && bearer(request) === null
		? sessionStarted(context, token, body)
		: json(200, body);
}

async function logout(context: AccountsContext, request: Request): Promise<Response> {
	await readJson(request);
	const token = currentToken(context, request);
	if (token !== undefined) await context.store.deleteSession(token);
	return json(204, null, {
		"Set-Cookie": sessionCookie(null, 0, context.config.secureCookies),
	});
}

async function listFiles(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	const accept = (new URL(request.url).searchParams.get("accept") ?? "")
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean);
	const files = await context.store.files(user.id);
	return json(200, files.filter((file) => matches(file, accept)).map(cloudFile));
}

async function readFile(context: AccountsContext, request: Request, id: string) {
	const user = await signedIn(context, request);
	const file = await context.store.file(user.id, id);
	const contents = file === null ? null : await context.files.get(fileName(user.id, file.id));
	if (file === null || contents === null) throw new HttpError(404, "NOT_FOUND", "No such file");
	return new Response(contents, {
		headers: {
			...FILE_HEADERS,
			"X-File-Name": encodeURIComponent(file.name),
			"X-File-Type": file.type,
			"X-File-Modified": String(file.modifiedAt),
		},
	});
}

const goodFileName = (name: string) =>
	name !== "" && name.length <= 255 && !name.includes("\u0000");

/** The name and type the headers of a save give the file. */
function fileDetails(request: Request): { name: string; type: string } {
	let name: string;
	try {
		name = decodeURIComponent(request.headers.get("X-File-Name") ?? "").trim();
	} catch {
		name = "";
	}
	if (!goodFileName(name))
		throw new HttpError(400, "INVALID_REQUEST", "Name the file in X-File-Name");
	const type = (request.headers.get("Content-Type") ?? "application/octet-stream").toLowerCase();
	if (!MIME_TYPE.test(type)) throw new HttpError(400, "INVALID_REQUEST", "Unknown file type");
	return { name, type };
}

/**
 * Records contents stored under `uploadId`: as a new file with that id, or as the contents of the
 * file `replaces`, which they overwrite only once the save has passed the account's limits.
 */
async function recordUpload(
	context: AccountsContext,
	upload: {
		userId: string;
		uploadId: string;
		replaces: string | undefined;
		file: { name: string; type: string; size: number };
		folder: string | null;
	},
): Promise<FileRecord | null> {
	const { userId, uploadId, replaces, file, folder } = upload;
	try {
		if (replaces === undefined)
			return await context.store.saveFile(
				userId,
				{ ...file, folder, newId: uploadId },
				async () => {},
			);
		return await context.store.saveFile(userId, { ...file, id: replaces }, async (id) => {
			const stored = await context.files.get(fileName(userId, uploadId));
			if (stored === null) throw new Error(`The upload ${uploadId} is gone`);
			await context.files.put(fileName(userId, id), stored, file.size);
		});
	} catch (error) {
		return overLimit(error, TOO_MANY);
	}
}

async function saveFile(
	context: AccountsContext,
	request: Request,
	id: string | undefined,
): Promise<Response> {
	const user = await signedIn(context, request);
	await limited(context, `files:${user.id}`);
	const details = fileDetails(request);
	const folder = request.headers.get("X-File-Folder");
	const replaced = id === undefined ? null : await context.store.file(user.id, id);
	if (id !== undefined && replaced === null) throw new HttpError(404, "NOT_FOUND", "No such file");
	const { contents, size } = await fileContents(request);
	if (user.storageUsed - (replaced?.size ?? 0) + size > STORAGE_LIMIT) throw storageFull();

	// The contents are stored before the transaction that records them, so a slow upload holds no
	// database connection and no lock. They wait under an id of their own, which a new file keeps.
	const uploadId = crypto.randomUUID();
	await context.files.put(fileName(user.id, uploadId), contents, size);
	let saved: FileRecord | null = null;
	try {
		const upload = { userId: user.id, uploadId, replaces: id, file: { ...details, size }, folder };
		saved = await withFolders(() => recordUpload(context, upload));
	} finally {
		if (saved?.id !== uploadId)
			await context.files
				.delete(fileName(user.id, uploadId))
				.catch((error: unknown) => console.error(error));
	}
	if (saved === null) throw new HttpError(404, "NOT_FOUND", "No such file");
	return json(id === undefined ? 201 : 200, cloudFile(saved));
}

/** Renames a file or moves it to another folder. */
async function changeFile(context: AccountsContext, request: Request, id: string) {
	const user = await signedIn(context, request);
	const body = await readJson(request);
	const name = typeof body.name === "string" ? body.name.trim() : "";
	if (body.name !== undefined && !goodFileName(name))
		throw new HttpError(400, "INVALID_REQUEST", "Give the file a name of 1 to 255 characters");
	const folder = folderField(body, "folder");
	const changed = await withFolders(() =>
		context.store.changeFile(user.id, id, {
			...(body.name === undefined ? {} : { name }),
			...(folder === undefined ? {} : { folder }),
		}),
	);
	if (changed === null) throw new HttpError(404, "NOT_FOUND", "No such file");
	return json(200, cloudFile(changed));
}

async function deleteFile(context: AccountsContext, request: Request, id: string) {
	const user = await signedIn(context, request);
	const deleted = await context.store.deleteFile(user.id, id, async (fileId) => {
		await context.files.delete(fileName(user.id, fileId));
	});
	if (!deleted) throw new HttpError(404, "NOT_FOUND", "No such file");
	return json(204, null);
}

function telemetryProps(value: unknown): Record<string, string | number | boolean> {
	if (value === undefined) return {};
	const entries = typeof value === "object" && value !== null ? Object.entries(value) : null;
	const valid =
		entries !== null &&
		!Array.isArray(value) &&
		entries.length <= 20 &&
		entries.every(
			([key, prop]) =>
				EVENT_NAME.test(key) &&
				key.length <= 60 &&
				(typeof prop === "boolean" ||
					(typeof prop === "number" && Number.isFinite(prop)) ||
					(typeof prop === "string" && prop.length <= 200)),
		);
	if (!valid) throw new HttpError(400, "INVALID_REQUEST", "Invalid event properties");
	return Object.fromEntries(entries ?? []);
}

/** Usage events: written without cookies, addresses or user ids (D38). */
async function telemetry(
	context: AccountsContext,
	request: Request,
	origin: EnvironmentConfig,
): Promise<Response> {
	const body = await readJson(request);
	const tool = stringField(body, "tool", 40);
	const name = stringField(body, "name", 60);
	const props = telemetryProps(body.props);
	const release = await context.currentRelease(origin.name);
	const entry = release?.tools.find((candidate) => candidate.id === tool);
	if (entry === undefined || !entry.telemetry_events.includes(name))
		throw new HttpError(400, "INVALID_REQUEST", `${tool} does not declare the event ${name}`);
	context.analytics.writeDataPoint({
		indexes: [tool],
		blobs: [origin.name, tool, name, JSON.stringify(props)],
		doubles: [1],
	});
	return json(204, null);
}

const ROUTES: Record<string, Route> = {
	"GET /api/me": (c, r) => me(c, r),
	"POST /api/auth/logout": (c, r) => logout(c, r),
	"GET /api/files": (c, r) => listFiles(c, r),
	"POST /api/files": (c, r) => saveFile(c, r, undefined),
	"GET /api/files/:id": (c, r, _o, id) => readFile(c, r, id),
	"PUT /api/files/:id": (c, r, _o, id) => saveFile(c, r, id),
	"PATCH /api/files/:id": (c, r, _o, id) => changeFile(c, r, id),
	"DELETE /api/files/:id": (c, r, _o, id) => deleteFile(c, r, id),
	"POST /api/telemetry": telemetry,
	"POST /api/assistant": assistant,
	...FOLDER_ROUTES,
	...WORK_SESSION_ROUTES,
	...SHARING_ROUTES,
	...DATA_ROUTES,
	...EMAIL_ROUTES,
	...GOOGLE_ROUTES,
	...APP_ROUTES,
	...AGENT_ROUTES,
};

/**
 * Every route as "METHOD /path", where `:id` stands for the id of a file, folder, app session or
 * work session. For a document's sharing it is the document's.
 */
export const ROUTE_NAMES = Object.keys(ROUTES);

/** An id that cannot be decoded, or holds a NUL, names nothing: no row has it. */
function route(request: Request): { handler: Route; id: string } | null {
	const path = new URL(request.url).pathname;
	const exact = ROUTES[`${request.method} ${path}`];
	if (exact !== undefined) return { handler: exact, id: "" };
	const match =
		/^(\/api\/(?:files|folders|agents|agent-files|app-sessions|work-sessions|session-files|sharing|shared|live))\/([^/]+)$/.exec(
			path,
		);
	if (match === null) return null;
	const handler = ROUTES[`${request.method} ${match[1]}/:id`];
	if (handler === undefined) return null;
	try {
		const id = decodeURIComponent(match[2] ?? "");
		return id.includes("\u0000") ? null : { handler, id };
	} catch {
		return null;
	}
}

export async function handleAccounts(request: Request, context: AccountsContext) {
	try {
		const { environments } = context.config;
		const url = new URL(request.url);
		await limitedByAddress(context, request);
		const site = environmentForShell(environments, url) ?? (environments[0] as EnvironmentConfig);
		const forAgent = await agentRequest(context, request, site);
		if (forAgent !== null) return forAgent;
		const found = route(request);
		if (found === null) throw new HttpError(404, "NOT_FOUND", "No such endpoint");
		const origin =
			request.method === "GET" || FROM_THE_APP.has(`${request.method} ${url.pathname}`)
				? site
				: requestOrigin(context.config, request);
		return await found.handler(context, request, origin, found.id);
	} catch (error) {
		if (error instanceof HttpError) return errorResponse(error);
		console.error(error);
		return errorResponse(new HttpError(500, "INTERNAL", "Something went wrong"));
	}
}
