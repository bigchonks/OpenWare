import type { EnvironmentConfig } from "@suite/platform/environments";
import type { Release } from "@suite/platform/release";
import { type AccountsConfig, requestOrigin } from "./config.ts";
import { newRecoveryCode, normalizeRecoveryCode, sha256Hex } from "./crypto.ts";
import {
	errorResponse,
	HttpError,
	json,
	readJson,
	sessionCookie,
	sessionToken,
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
	type AccountStore,
	type FileRecord,
	QuotaError,
	SESSION_SECONDS,
	STORAGE_LIMIT,
	type User,
} from "./store.ts";

export const MAX_FILE_BYTES = 100 * 1024 * 1024;
const RECOVERY_CODES = 10;
const EVENT_NAME = /^[a-z][a-z0-9_]*$/;
const MIME_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,127}$/;

/** The R2 calls user files need. */
export interface FileBucket {
	get(key: string): Promise<{ body: ReadableStream } | null>;
	put(key: string, value: ArrayBuffer): Promise<unknown>;
	delete(key: string): Promise<unknown>;
}

/** A Workers Analytics Engine dataset. */
export interface Analytics {
	writeDataPoint(point: { indexes?: string[]; blobs?: string[]; doubles?: number[] }): void;
}

export interface AccountsContext {
	config: AccountsConfig;
	store: AccountStore;
	files: FileBucket;
	analytics: Analytics;
	currentRelease: (environment: EnvironmentConfig["name"]) => Promise<Release | null>;
}

const fileKey = (userId: string, fileId: string) => `users/${userId}/${fileId}`;

function publicUser(user: User) {
	return { id: user.id, displayName: user.displayName, plan: user.plan };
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

function matches(file: FileRecord, accept: string[]): boolean {
	if (accept.length === 0) return true;
	return accept.some((entry) =>
		entry.startsWith(".")
			? file.name.toLowerCase().endsWith(entry.toLowerCase())
			: file.type === entry,
	);
}

async function signedIn(context: AccountsContext, request: Request): Promise<User> {
	const token = sessionToken(request, context.config.secureCookies);
	const user = token === null ? null : await context.store.sessionUser(token);
	if (user === null) throw new HttpError(401, "SIGNED_OUT", "Sign in first");
	return user;
}

async function startSession(context: AccountsContext, user: User, body: unknown) {
	const token = await context.store.createSession(user.id);
	return json(200, body, {
		"Set-Cookie": sessionCookie(token, SESSION_SECONDS, context.config.secureCookies),
	});
}

async function newRecoveryCodes(context: AccountsContext, userId: string): Promise<string[]> {
	const codes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
	const hashes = await Promise.all(codes.map((code) => sha256Hex(normalizeRecoveryCode(code))));
	await context.store.replaceRecoveryCodes(userId, hashes);
	return codes;
}

async function me(context: AccountsContext, request: Request): Promise<Response> {
	const token = sessionToken(request, context.config.secureCookies);
	const user = token === null ? null : await context.store.sessionUser(token);
	if (user === null) return json(200, { user: null });
	return json(200, {
		user: publicUser(user),
		storage: { used: user.storageUsed, limit: STORAGE_LIMIT },
		recoveryCodesLeft: await context.store.recoveryCodesLeft(user.id),
	});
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
	const user = await context.store.createUser(
		challenge.pendingUserId,
		challenge.displayName,
		passkey,
	);
	const recoveryCodes = await newRecoveryCodes(context, user.id);
	return startSession(context, user, { user: publicUser(user), recoveryCodes });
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
	if (passkey === null) throw new HttpError(400, "VERIFICATION_FAILED", "Unknown passkey");
	const counter = await verifyAuthentication(context.config, {
		origin: origin.shell_origin,
		challenge: challenge.challenge,
		response: body.response,
		passkey,
	});
	await context.store.usePasskey(passkey.id, counter);
	const user = await context.store.user(passkey.userId);
	if (user === null) throw new HttpError(400, "VERIFICATION_FAILED", "Unknown passkey");
	return startSession(context, user, { user: publicUser(user) });
}

async function recover(context: AccountsContext, request: Request): Promise<Response> {
	const code = normalizeRecoveryCode(stringField(await readJson(request), "code", 64));
	const userId = await context.store.useRecoveryCode(await sha256Hex(code));
	const user = userId === null ? null : await context.store.user(userId);
	if (user === null) throw new HttpError(400, "VERIFICATION_FAILED", "That code does not work");
	return startSession(context, user, { user: publicUser(user) });
}

async function logout(context: AccountsContext, request: Request): Promise<Response> {
	const token = sessionToken(request, context.config.secureCookies);
	if (token !== null) await context.store.deleteSession(token);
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
	if ((await context.store.passkey(passkey.id)) !== null)
		throw new HttpError(409, "CONFLICT", "That passkey is already registered");
	await context.store.addPasskey(user.id, passkey);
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
	if (await context.store.deletePasskey(user.id, id)) return json(204, null);
	const exists = (await context.store.passkeys(user.id)).some((key) => key.id === id);
	if (!exists) throw new HttpError(404, "NOT_FOUND", "No such passkey");
	throw new HttpError(409, "CONFLICT", "Add another passkey before removing your last one");
}

async function replaceRecoveryCodes(context: AccountsContext, request: Request) {
	const user = await signedIn(context, request);
	return json(200, { recoveryCodes: await newRecoveryCodes(context, user.id) });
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

async function saveFile(
	context: AccountsContext,
	request: Request,
	id: string | undefined,
): Promise<Response> {
	const user = await signedIn(context, request);
	let name: string;
	try {
		name = decodeURIComponent(request.headers.get("X-File-Name") ?? "").trim();
	} catch {
		name = "";
	}
	if (name === "" || name.length > 255)
		throw new HttpError(400, "INVALID_REQUEST", "Name the file in X-File-Name");
	const type = (request.headers.get("Content-Type") ?? "application/octet-stream").toLowerCase();
	if (!MIME_TYPE.test(type)) throw new HttpError(400, "INVALID_REQUEST", "Unknown file type");
	if (Number(request.headers.get("Content-Length") ?? 0) > MAX_FILE_BYTES)
		throw new HttpError(413, "QUOTA_EXCEEDED", "Files can be at most 100 MB");
	const data = await request.arrayBuffer();
	if (data.byteLength > MAX_FILE_BYTES)
		throw new HttpError(413, "QUOTA_EXCEEDED", "Files can be at most 100 MB");
	const details = { name, type, size: data.byteLength, ...(id === undefined ? {} : { id }) };
	try {
		const saved = await context.store.saveFile(user.id, details, (fileId) =>
			context.files.put(fileKey(user.id, fileId), data).then(() => undefined),
		);
		if (saved === null) throw new HttpError(404, "NOT_FOUND", "No such file");
		return json(id === undefined ? 201 : 200, cloudFile(saved));
	} catch (error) {
		if (error instanceof QuotaError)
			throw new HttpError(413, "QUOTA_EXCEEDED", "Your 1 GB of cloud storage is full");
		throw error;
	}
}

async function deleteFile(context: AccountsContext, request: Request, id: string) {
	const user = await signedIn(context, request);
	if (!(await context.store.deleteFile(user.id, id)))
		throw new HttpError(404, "NOT_FOUND", "No such file");
	await context.files.delete(fileKey(user.id, id));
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

type Route = (
	context: AccountsContext,
	request: Request,
	origin: EnvironmentConfig,
	id: string,
) => Promise<Response>;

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
	"POST /api/telemetry": telemetry,
};

function route(request: Request): { handler: Route; id: string } | null {
	const path = new URL(request.url).pathname;
	const exact = ROUTES[`${request.method} ${path}`];
	if (exact !== undefined) return { handler: exact, id: "" };
	const match = /^(\/api\/(?:files|passkeys))\/([^/]+)$/.exec(path);
	if (match === null) return null;
	const handler = ROUTES[`${request.method} ${match[1]}/:id`];
	return handler === undefined ? null : { handler, id: decodeURIComponent(match[2] ?? "") };
}

export async function handleAccounts(request: Request, context: AccountsContext) {
	try {
		const found = route(request);
		if (found === null) throw new HttpError(404, "NOT_FOUND", "No such endpoint");
		const origin =
			request.method === "GET"
				? (context.config.environments[0] as EnvironmentConfig)
				: requestOrigin(context.config, request);
		return await found.handler(context, request, origin, found.id);
	} catch (error) {
		if (error instanceof HttpError) return errorResponse(error);
		console.error(error);
		return errorResponse(new HttpError(500, "INTERNAL", "Something went wrong"));
	}
}
