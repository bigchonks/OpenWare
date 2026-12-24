import { type EnvironmentConfig, environmentForShell } from "@openware/platform/environments";
import { APP_ROUTES, FROM_THE_APP } from "./app-auth.ts";
import { assistant } from "./assistant.ts";
import { requestOrigin } from "./config.ts";
import {
	type AccountsContext,
	currentToken,
	limited,
	publicUser,
	type Route,
	sessionStarted,
	signedIn,
} from "./context.ts";
import { newRecoveryCode, normalizeRecoveryCode, sha256Hex } from "./crypto.ts";
import { EMAIL_ROUTES } from "./email-auth.ts";
import { GOOGLE_ROUTES } from "./google-auth.ts";
import {
	contentLength,
	errorResponse,
	HttpError,
	json,
	readJson,
	readLimited,
	sessionCookie,
	stringField,
} from "./http.ts";
import {
	authenticationOptions,
	claimedCredential,
	registrationOptions,
	verifyAuthentication,
	verifyRegistration,
} from "./passkeys.ts";
import {
	FILE_LIMIT,
	type FileRecord,
	PasskeyTakenError,
	QuotaError,
	STORAGE_LIMIT,
	ToolChangedError,
	UUID,
	WORK_SESSION_LIMIT,
	type WorkSessionRecord,
} from "./store.ts";

export const MAX_FILE_BYTES = 100 * 1024 * 1024;
const RECOVERY_CODES = 10;
const EVENT_NAME = /^[a-z][a-z0-9_]*$/;
const MIME_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,127}$/;
const WORK_SESSION_TOOL = /^[a-z][a-z0-9-]{0,63}$/;
const WORK_SESSION_TITLE = 120;

const fileKey = (userId: string, fileId: string) => `users/${userId}/${fileId}`;
/** Beside the user's files, which are named by a bare id, under the same per-user prefix. */
const workSessionKey = (userId: string, id: string) => `users/${userId}/work-sessions/${id}`;

const taken = () => new HttpError(409, "CONFLICT", "That passkey is already registered");
const unknownPasskey = () =>
	new HttpError(
		400,
		"UNKNOWN_PASSKEY",
		"That passkey does not belong to an account. It may have been removed",
	);
const tooLarge = () => new HttpError(413, "QUOTA_EXCEEDED", "Files can be at most 100 MB");
const storageFull = () =>
	new HttpError(413, "QUOTA_EXCEEDED", "Your 1 GB of cloud storage is full");
const workSessionTooLarge = () =>
	new HttpError(413, "QUOTA_EXCEEDED", "A session can be at most 100 MB");
const noWorkSession = () => new HttpError(404, "NOT_FOUND", "No such session");

/** The kind of request a path is, for those limited by address. */
function addressLimited(path: string): "auth" | "telemetry" | null {
	if (path.startsWith("/api/auth/")) return "auth";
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

/** A new set of recovery codes, and the hashes to store for them. */
async function newRecoveryCodes(): Promise<{ codes: string[]; hashes: string[] }> {
	const codes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
	const hashes = await Promise.all(codes.map((code) => sha256Hex(normalizeRecoveryCode(code))));
	return { codes, hashes };
}

async function me(context: AccountsContext, request: Request): Promise<Response> {
	const token = currentToken(context, request);
	const user = token === undefined ? null : await context.store.sessionUser(token);
	// What the service is set up for, so the shell offers only the ways to sign in that work.
	const methods = { email: context.mail !== undefined, google: context.google !== undefined };
	const on = ((await context.assistant?.current()) ?? null) !== null;
	if (token === undefined || user === null)
		return json(200, { user: null, methods, assistant: on });
	const body = {
		user: publicUser(user),
		methods,
		assistant: on,
		storage: { used: user.storageUsed, limit: STORAGE_LIMIT },
		recoveryCodesLeft: await context.store.recoveryCodesLeft(user.id),
		email: user.email,
		hasPassword: user.hasPassword,
		google: await context.store.identityEmail(user.id, "google"),
	};
	// The shell asks who is signed in on every page load, so this is where a session in use renews.
	return (await context.store.renewSession(token))
		? sessionStarted(context, token, body)
		: json(200, body);
}

async function registerOptions(context: AccountsContext, request: Request): Promise<Response> {
	const displayName = stringField(await readJson(request), "displayName", 64).trim();
	if (displayName === "") throw new HttpError(400, "INVALID_REQUEST", "Give a name");
	const pendingUserId = crypto.randomUUID();
	const options = await registrationOptions(context.config, { id: pendingUserId, displayName });
	const challengeId = await context.store.createChallenge("register", options.challenge, {
		pendingUserId,
		displayName,
	});
	return json(200, { challengeId, options });
}

async function registerVerify(
	context: AccountsContext,
	request: Request,
	origin: EnvironmentConfig,
): Promise<Response> {
	const body = await readJson(request);
	const challenge = await context.store.takeChallenge(stringField(body, "challengeId"), "register");
	if (challenge?.pendingUserId == null || challenge.displayName === null)
		throw new HttpError(400, "VERIFICATION_FAILED", "The sign-up expired; start again");
	const passkey = await verifyRegistration(
		context.config,
		origin.shell_origin,
		challenge.challenge,
		body.response,
	);
	const { codes, hashes } = await newRecoveryCodes();
	try {
		const { user, token } = await context.store.createAccount(
			{
				id: challenge.pendingUserId,
				displayName: challenge.displayName,
				passkey,
				codeHashes: hashes,
			},
			currentToken(context, request),
		);
		return sessionStarted(context, token, { user: publicUser(user), recoveryCodes: codes });
	} catch (error) {
		if (error instanceof PasskeyTakenError) throw taken();
		throw error;
	}
}

async function loginOptions(context: AccountsContext): Promise<Response> {
	const options = await authenticationOptions(context.config);
	const challengeId = await context.store.createChallenge("login", options.challenge);
	return json(200, { challengeId, options });
}

async function loginVerify(
	context: AccountsContext,
	request: Request,
	origin: EnvironmentConfig,
): Promise<Response> {
	const body = await readJson(request);
	const challenge = await context.store.takeChallenge(stringField(body, "challengeId"), "login");
	if (challenge === null)
		throw new HttpError(400, "VERIFICATION_FAILED", "The sign-in expired; start again");
	const passkey = await context.store.passkey(claimedCredential(body.response));
	if (passkey === null) throw unknownPasskey();
	const counter = await verifyAuthentication(context.config, {
		origin: origin.shell_origin,
		challenge: challenge.challenge,
		response: body.response,
		passkey,
	});
	await context.store.usePasskey(passkey.id, counter);
	const user = await context.store.user(passkey.userId);
	if (user === null) throw unknownPasskey();
	const token = await context.store.createSession(user.id, currentToken(context, request));
	return sessionStarted(context, token, { user: publicUser(user) });
}

/** A recovery code stands in for a lost passkey, so using one also ends the account's sessions. */
async function recover(context: AccountsContext, request: Request): Promise<Response> {
	const code = normalizeRecoveryCode(stringField(await readJson(request), "code", 64));
	const recovered = await context.store.recoverSession(
		await sha256Hex(code),
		currentToken(context, request),
	);
	if (recovered === null)
		throw new HttpError(400, "VERIFICATION_FAILED", "That code does not work");
	return sessionStarted(context, recovered.token, { user: publicUser(recovered.user) });
}

async function logout(context: AccountsContext, request: Request): Promise<Response> {
	await readJson(request);
	const token = currentToken(context, request);
	if (token !== undefined) await context.store.deleteSession(token);
	return json(204, null, {
		"Set-Cookie": sessionCookie(null, 0, context.config.secureCookies),
	});
}

async function addPasskeyOptions(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	const existing = await context.store.passkeys(user.id);
	const options = await registrationOptions(context.config, user, existing);
	const challengeId = await context.store.createChallenge("add-passkey", options.challenge, {
		userId: user.id,
	});
	return json(200, { challengeId, options });
}

async function addPasskeyVerify(
	context: AccountsContext,
	request: Request,
	origin: EnvironmentConfig,
): Promise<Response> {
	const user = await signedIn(context, request);
	const body = await readJson(request);
	const challenge = await context.store.takeChallenge(
		stringField(body, "challengeId"),
		"add-passkey",
	);
	if (challenge === null || challenge.userId !== user.id)
		throw new HttpError(400, "VERIFICATION_FAILED", "Adding the passkey expired; start again");
	const passkey = await verifyRegistration(
		context.config,
		origin.shell_origin,
		challenge.challenge,
		body.response,
	);
	try {
		await context.store.addPasskey(user.id, passkey);
	} catch (error) {
		if (error instanceof PasskeyTakenError) throw taken();
		throw error;
	}
	return json(201, { id: passkey.id });
}

async function listPasskeys(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	const keys = await context.store.passkeys(user.id);
	return json(
		200,
		keys.map((key) => ({ id: key.id, createdAt: key.createdAt, lastUsedAt: key.lastUsedAt })),
	);
}

async function deletePasskey(
	context: AccountsContext,
	request: Request,
	id: string,
): Promise<Response> {
	const user = await signedIn(context, request);
	if (await context.store.deletePasskey(user.id, id, currentToken(context, request)))
		return json(204, null);
	const exists = (await context.store.passkeys(user.id)).some((key) => key.id === id);
	if (!exists) throw new HttpError(404, "NOT_FOUND", "No such passkey");
	throw new HttpError(
		409,
		"CONFLICT",
		"Add another way to sign in before removing your last passkey",
	);
}

async function replaceRecoveryCodes(context: AccountsContext, request: Request) {
	const user = await signedIn(context, request);
	await readJson(request);
	const { codes, hashes } = await newRecoveryCodes();
	await context.store.replaceRecoveryCodes(user.id, hashes);
	return json(200, { recoveryCodes: codes });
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

/** File contents, served so a browser never renders them on the shell's origin. */
async function readFile(context: AccountsContext, request: Request, id: string) {
	const user = await signedIn(context, request);
	const file = await context.store.file(user.id, id);
	const object = file === null ? null : await context.files.get(fileKey(user.id, file.id));
	if (file === null || object === null) throw new HttpError(404, "NOT_FOUND", "No such file");
	return new Response(object.body, {
		headers: {
			"Content-Type": "application/octet-stream",
			"Content-Disposition": "attachment",
			"Content-Security-Policy": "sandbox",
			"X-Content-Type-Options": "nosniff",
			"Cache-Control": "private, no-store",
			"X-File-Name": encodeURIComponent(file.name),
			"X-File-Type": file.type,
			"X-File-Modified": String(file.modifiedAt),
		},
	});
}

/** The name and type the headers of a save give the file. */
function fileDetails(request: Request): { name: string; type: string } {
	let name: string;
	try {
		name = decodeURIComponent(request.headers.get("X-File-Name") ?? "").trim();
	} catch {
		name = "";
	}
	if (name === "" || name.length > 255 || name.includes("\u0000"))
		throw new HttpError(400, "INVALID_REQUEST", "Name the file in X-File-Name");
	const type = (request.headers.get("Content-Type") ?? "application/octet-stream").toLowerCase();
	if (!MIME_TYPE.test(type)) throw new HttpError(400, "INVALID_REQUEST", "Unknown file type");
	return { name, type };
}

/**
 * The contents of a save and the size to expect of them. A body of known length is passed on as it
 * arrives, never held whole here. R2 takes no stream of unknown length, so any other body is read
 * first, within the size limit.
 */
async function fileContents(
	request: Request,
): Promise<{ contents: Uint8Array<ArrayBuffer> | ReadableStream; expected: number }> {
	const declared = contentLength(request);
	if (declared === null || request.body === null) {
		const contents = await readLimited(request, MAX_FILE_BYTES, tooLarge);
		return { contents, expected: contents.byteLength };
	}
	if (declared > MAX_FILE_BYTES) throw tooLarge();
	return { contents: request.body, expected: declared };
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
	},
): Promise<FileRecord | null> {
	const { userId, uploadId, replaces, file } = upload;
	try {
		if (replaces === undefined)
			return await context.store.saveFile(userId, { ...file, newId: uploadId }, async () => {});
		return await context.store.saveFile(userId, { ...file, id: replaces }, async (id) => {
			const stored = await context.files.get(fileKey(userId, uploadId));
			if (stored === null) throw new Error(`The upload ${uploadId} is gone`);
			await context.files.put(fileKey(userId, id), stored.body);
		});
	} catch (error) {
		if (!(error instanceof QuotaError)) throw error;
		if (error.limit === "storage") throw storageFull();
		const limit = FILE_LIMIT.toLocaleString("en-US");
		throw new HttpError(413, "QUOTA_EXCEEDED", `An account can hold ${limit} cloud files`);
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
	const replaced = id === undefined ? null : await context.store.file(user.id, id);
	if (id !== undefined && replaced === null) throw new HttpError(404, "NOT_FOUND", "No such file");
	const { contents, expected } = await fileContents(request);
	if (user.storageUsed - (replaced?.size ?? 0) + expected > STORAGE_LIMIT) throw storageFull();

	// The contents are stored before the transaction that records them, so a slow upload holds no
	// database connection and no lock. They wait under an id of their own, which a new file keeps.
	const uploadId = crypto.randomUUID();
	const { size } = await context.files.put(fileKey(user.id, uploadId), contents);
	let saved: FileRecord | null = null;
	try {
		if (size > MAX_FILE_BYTES) throw tooLarge();
		const file = { ...details, size };
		saved = await recordUpload(context, { userId: user.id, uploadId, replaces: id, file });
	} finally {
		if (saved?.id !== uploadId)
			await context.files
				.delete(fileKey(user.id, uploadId))
				.catch((error: unknown) => console.error(error));
	}
	if (saved === null) throw new HttpError(404, "NOT_FOUND", "No such file");
	return json(id === undefined ? 201 : 200, cloudFile(saved));
}

async function deleteFile(context: AccountsContext, request: Request, id: string) {
	const user = await signedIn(context, request);
	const deleted = await context.store.deleteFile(user.id, id, async (fileId) => {
		await context.files.delete(fileKey(user.id, fileId));
	});
	if (!deleted) throw new HttpError(404, "NOT_FOUND", "No such file");
	return json(204, null);
}

function workSession(session: WorkSessionRecord) {
	return {
		id: session.id,
		tool: session.tool,
		title: session.title,
		size: session.size,
		createdAt: session.createdAt,
		modifiedAt: session.modifiedAt,
	};
}

async function listWorkSessions(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	return json(200, (await context.store.workSessions(user.id)).map(workSession));
}

/** A session with its state, whose stored JSON text goes into the answer as it is, unparsed. */
async function readWorkSession(context: AccountsContext, request: Request, id: string) {
	const user = await signedIn(context, request);
	const session = await context.store.workSession(user.id, id);
	const object =
		session === null ? null : await context.files.get(workSessionKey(user.id, session.id));
	if (session === null || object === null) throw noWorkSession();
	const state = await new Response(object.body).text();
	const details = JSON.stringify(workSession(session)).slice(0, -1);
	return new Response(`${details},"state":${state}}`, {
		headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
	});
}

/** The tool, title and state of a session save, with the state as the JSON text to store. */
async function workSessionDetails(request: Request) {
	const body = await readJson(request, MAX_FILE_BYTES, workSessionTooLarge);
	const { tool } = body;
	if (typeof tool !== "string" || !WORK_SESSION_TOOL.test(tool))
		throw new HttpError(400, "INVALID_REQUEST", "That is not an app");
	const title = typeof body.title === "string" ? body.title.trim() : "";
	// Postgres counts code points, of which each takes at most two UTF-16 units.
	const titled =
		title !== "" &&
		title.length <= 2 * WORK_SESSION_TITLE &&
		[...title].length <= WORK_SESSION_TITLE &&
		!title.includes("\u0000");
	if (!titled)
		throw new HttpError(400, "INVALID_REQUEST", "Give the session a title of 1 to 120 characters");
	if (!Object.hasOwn(body, "state"))
		throw new HttpError(400, "INVALID_REQUEST", "Give the session's state");
	return { tool, title, state: new TextEncoder().encode(JSON.stringify(body.state)) };
}

/** Records a session and stores its state, within the account's limits. */
async function recordWorkSession(
	context: AccountsContext,
	userId: string,
	session: { id: string; tool: string; title: string; state: Uint8Array<ArrayBuffer> },
) {
	const { state, ...details } = session;
	try {
		return await context.store.saveWorkSession(
			userId,
			{ ...details, size: state.byteLength },
			async (id) => {
				await context.files.put(workSessionKey(userId, id), state);
			},
		);
	} catch (error) {
		if (error instanceof ToolChangedError)
			throw new HttpError(400, "INVALID_REQUEST", "A session stays with the app it was made in");
		if (!(error instanceof QuotaError)) throw error;
		if (error.limit === "storage") throw storageFull();
		const limit = WORK_SESSION_LIMIT.toLocaleString("en-US");
		throw new HttpError(413, "QUOTA_EXCEEDED", `An account can keep ${limit} sessions`);
	}
}

async function saveWorkSession(context: AccountsContext, request: Request, id: string) {
	const user = await signedIn(context, request);
	await limited(context, `work-sessions:${user.id}`);
	if (!UUID.test(id)) throw noWorkSession();
	const details = await workSessionDetails(request);
	const saved = await recordWorkSession(context, user.id, { id, ...details });
	if (saved === null) throw noWorkSession();
	return json(saved.created ? 201 : 200, workSession(saved.session));
}

async function deleteWorkSession(context: AccountsContext, request: Request, id: string) {
	const user = await signedIn(context, request);
	const deleted = await context.store.deleteWorkSession(user.id, id, async (sessionId) => {
		await context.files.delete(workSessionKey(user.id, sessionId));
	});
	if (!deleted) throw noWorkSession();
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
	"POST /api/auth/register/options": (c, r) => registerOptions(c, r),
	"POST /api/auth/register/verify": registerVerify,
	"POST /api/auth/login/options": (c) => loginOptions(c),
	"POST /api/auth/login/verify": loginVerify,
	"POST /api/auth/recover": (c, r) => recover(c, r),
	"POST /api/auth/logout": (c, r) => logout(c, r),
	"GET /api/passkeys": (c, r) => listPasskeys(c, r),
	"POST /api/passkeys/options": (c, r) => addPasskeyOptions(c, r),
	"POST /api/passkeys/verify": addPasskeyVerify,
	"DELETE /api/passkeys/:id": (c, r, _o, id) => deletePasskey(c, r, id),
	"POST /api/recovery-codes": (c, r) => replaceRecoveryCodes(c, r),
	"GET /api/files": (c, r) => listFiles(c, r),
	"POST /api/files": (c, r) => saveFile(c, r, undefined),
	"GET /api/files/:id": (c, r, _o, id) => readFile(c, r, id),
	"PUT /api/files/:id": (c, r, _o, id) => saveFile(c, r, id),
	"DELETE /api/files/:id": (c, r, _o, id) => deleteFile(c, r, id),
	"GET /api/work-sessions": (c, r) => listWorkSessions(c, r),
	"GET /api/work-sessions/:id": (c, r, _o, id) => readWorkSession(c, r, id),
	"PUT /api/work-sessions/:id": (c, r, _o, id) => saveWorkSession(c, r, id),
	"DELETE /api/work-sessions/:id": (c, r, _o, id) => deleteWorkSession(c, r, id),
	"POST /api/telemetry": telemetry,
	"POST /api/assistant": assistant,
	...EMAIL_ROUTES,
	...GOOGLE_ROUTES,
	...APP_ROUTES,
};

/**
 * Every route as "METHOD /path", where `:id` stands for the id of a file, passkey, app session or
 * work session.
 */
export const ROUTE_NAMES = Object.keys(ROUTES);

/** An id that cannot be decoded, or holds a NUL, names nothing: no row has it. */
function route(request: Request): { handler: Route; id: string } | null {
	const path = new URL(request.url).pathname;
	const exact = ROUTES[`${request.method} ${path}`];
	if (exact !== undefined) return { handler: exact, id: "" };
	const match = /^(\/api\/(?:files|passkeys|app-sessions|work-sessions))\/([^/]+)$/.exec(path);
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
		const found = route(request);
		if (found === null) throw new HttpError(404, "NOT_FOUND", "No such endpoint");
		const { environments } = context.config;
		const url = new URL(request.url);
		const origin =
			request.method === "GET" || FROM_THE_APP.has(`${request.method} ${url.pathname}`)
				? (environmentForShell(environments, url) ?? (environments[0] as EnvironmentConfig))
				: requestOrigin(context.config, request);
		await limitedByAddress(context, request);
		return await found.handler(context, request, origin, found.id);
	} catch (error) {
		if (error instanceof HttpError) return errorResponse(error);
		console.error(error);
		return errorResponse(new HttpError(500, "INTERNAL", "Something went wrong"));
	}
}
