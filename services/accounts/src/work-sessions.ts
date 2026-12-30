import {
	areEdits,
	type Edit,
	EditError,
	type Json,
	withEdits,
} from "@openware/platform/state-edits";
import { type AccountsContext, limited, type Route, signedIn } from "./context.ts";
import { sha256Hex } from "./crypto.ts";
import { UUID } from "./database.ts";
import { FILE_HEADERS, HttpError, json, readJson } from "./http.ts";
import { STORAGE_LIMIT, WORK_SESSION_LIMIT } from "./limits.ts";
import { type SessionFile, ToolChangedError, type WorkSessionRecord } from "./session-store.ts";
import { limitLink, readable } from "./sharing.ts";
import { fileContents, MAX_FILE_BYTES, overLimit, storageFull } from "./uploads.ts";
import { sessionFileName, workSessionName } from "./user-files.ts";

const TOOL = /^[a-z][a-z0-9-]{0,63}$/;
const HASH = /^[0-9a-f]{64}$/;
const TITLE = 120;
const PATH = 1024;
/** Files one session can have. */
const FILES = 2_000;
const TOO_MANY = `An account can keep ${WORK_SESSION_LIMIT.toLocaleString("en-US")} sessions`;

const tooLarge = () => new HttpError(413, "QUOTA_EXCEEDED", "A session can be at most 100 MB");
const none = () => new HttpError(404, "NOT_FOUND", "No such session");
const refused = (message: string) => new HttpError(400, "INVALID_REQUEST", message);
const ownerFull = () =>
	new HttpError(413, "QUOTA_EXCEEDED", "The cloud storage of the document's owner is full");
/** The shell answers this by sending the whole state. */
const outOfDate = () =>
	new HttpError(409, "CONFLICT", "The session is not as it was before these changes");

const encode = (state: string) => new TextEncoder().encode(state);

/** Deletes what nothing refers to any more. A failure leaves only bytes nobody sees. */
async function discard(context: AccountsContext, userId: string, files: string[]): Promise<void> {
	if (files.length === 0) return;
	await context.files
		.deleteMany(files.map((id) => sessionFileName(userId, id)))
		.catch((error: unknown) => console.error("Unused files not deleted:", error));
}

async function list(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	return json(200, await context.store.sessions.all(user.id));
}

/** The state's JSON text as it is stored, or null when it is gone. */
async function stored(context: AccountsContext, userId: string, id: string) {
	const contents = await context.files.get(workSessionName(userId, id));
	return contents === null ? null : new Response(contents).text();
}

/**
 * A session with its files and its state, whose stored text goes into the answer unparsed. One that
 * another person shares also has its `owner`.
 */
const read: Route = async (context, request, _origin, id) => {
	await limitLink(context, request);
	const { ownerId, session, owner, role } = await readable(context, request, id);
	const [state, files] = await Promise.all([
		stored(context, ownerId, id),
		context.store.sessions.files(id),
	]);
	if (state === null) throw none();
	const details = JSON.stringify({ ...session, owner, role, files }).slice(0, -1);
	return new Response(`${details},"state":${state}}`, {
		headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
	});
};

function titleField(body: Record<string, unknown>): string {
	const title = typeof body.title === "string" ? body.title.trim() : "";
	// Postgres counts code points, of which each takes at most two UTF-16 units.
	const good =
		title !== "" &&
		title.length <= 2 * TITLE &&
		[...title].length <= TITLE &&
		!title.includes("\u0000");
	if (!good) throw refused(`Give the session a title of 1 to ${TITLE} characters`);
	return title;
}

const goodPath = (path: unknown): path is string =>
	typeof path === "string" && path !== "" && path.length <= PATH && !path.includes("\u0000");

function isFile(value: unknown): value is SessionFile {
	const { path, hash, size } = (value ?? {}) as Record<string, unknown>;
	return (
		goodPath(path) &&
		typeof hash === "string" &&
		HASH.test(hash) &&
		Number.isSafeInteger(size) &&
		Number(size) >= 0
	);
}

/** The files a save names. A save without any says nothing of them, and they stay. */
function filesField(body: Record<string, unknown>): SessionFile[] | undefined {
	const { files } = body;
	if (files === undefined) return undefined;
	if (!Array.isArray(files) || files.length > FILES || !files.every(isFile))
		throw refused(`Give the session at most ${FILES} files, each with path, hash and size`);
	return files;
}

/** What a save says of the session beside its state. */
async function details(request: Request) {
	const body = await readJson(request, MAX_FILE_BYTES, tooLarge);
	const { tool } = body;
	if (typeof tool !== "string" || !TOOL.test(tool)) throw refused("That is not an app");
	return { body, session: { tool, title: titleField(body), files: filesField(body) } };
}

async function record(
	context: AccountsContext,
	userId: string,
	session: { id: string; tool: string; title: string; files: SessionFile[] | undefined },
	state: (modifiedAt: number | null) => Promise<Uint8Array<ArrayBuffer>>,
): Promise<Response> {
	if (context.rooms !== undefined && (await context.store.sharing.isShared(session.id))) {
		// Those in it have a newer document than this save knows of.
		if (await context.rooms.busy(session.id))
			throw new HttpError(409, "LIVE", "People are working on this document together");
	}
	const saved = await context.store.sessions
		.save(userId, session, state, (bytes) =>
			context.files.put(workSessionName(userId, session.id), bytes, bytes.byteLength),
		)
		.catch((error: unknown) => {
			if (error instanceof ToolChangedError)
				throw refused("A session stays with the app it was made in");
			return overLimit(error, TOO_MANY);
		});
	if (saved === null) throw none();
	await discard(context, userId, saved.unused);
	const answer: WorkSessionRecord & { missing: string[] } = {
		...saved.session,
		missing: saved.missing,
	};
	return json(saved.created ? 201 : 200, answer);
}

/** Saves a session's whole state. */
const save: Route = async (context, request, _origin, id) => {
	const user = await signedIn(context, request);
	await limited(context, `work-sessions:${user.id}`);
	if (!UUID.test(id)) throw none();
	const { body, session } = await details(request);
	if (!Object.hasOwn(body, "state")) throw refused("Give the session's state");
	const state = encode(JSON.stringify(body.state));
	return record(context, user.id, { id, ...session }, async () => state);
};

function edited(text: string, edits: Edit[]): Uint8Array<ArrayBuffer> {
	try {
		const state = encode(JSON.stringify(withEdits(JSON.parse(text) as Json, edits)));
		if (state.byteLength > MAX_FILE_BYTES) throw tooLarge();
		return state;
	} catch (error) {
		throw error instanceof EditError ? refused(error.message) : error;
	}
}

/**
 * Changes a session's state by what the person changed. `base` is the SHA-256 of the state the
 * changes were made to: when the saved one is another, nothing changes and the shell sends the
 * whole state instead.
 */
const change: Route = async (context, request, _origin, id) => {
	const user = await signedIn(context, request);
	await limited(context, `work-sessions:${user.id}`);
	if (!UUID.test(id)) throw none();
	const { body, session } = await details(request);
	const { base, edits } = body;
	if (typeof base !== "string" || !areEdits(edits))
		throw refused("Give the changes and their base");
	return record(context, user.id, { id, ...session }, async (modifiedAt) => {
		const text = modifiedAt !== null ? await stored(context, user.id, id) : null;
		if (text === null || (await sha256Hex(text)) !== base) throw outOfDate();
		return edited(text, edits);
	});
};

const remove: Route = async (context, request, _origin, id) => {
	const user = await signedIn(context, request);
	const shared = context.rooms !== undefined && (await context.store.sharing.isShared(id));
	const unused = await context.store.sessions.delete(user.id, id, () =>
		context.files.delete(workSessionName(user.id, id)),
	);
	if (unused === null) throw none();
	if (shared) await context.rooms?.gone(id);
	await discard(context, user.id, unused);
	return json(204, null);
};

/** Where a file is in its session's state. */
function pathsOf(request: Request, hash: string): string[] {
	const paths = new URL(request.url).searchParams.getAll("path");
	if (!HASH.test(hash) || paths.length === 0 || paths.length > FILES || !paths.every(goodPath))
		throw refused("Name the file by its hash, with its session and paths");
	return paths;
}

/**
 * Stores a file a session's state names: `?session=<id>&path=<path>`, with a path for each place. It
 * goes to the account of the session's owner, whoever of those who can edit it sends it.
 */
const addFile: Route = async (context, request, _origin, hash) => {
	const session = new URL(request.url).searchParams.get("session") ?? "";
	const { ownerId, role, user } = await readable(context, request, session);
	if (user === null || role !== "edit") throw none();
	const paths = pathsOf(request, hash);
	await limited(context, `work-sessions:${user.id}`);
	const { contents, size } = await fileContents(request);
	const known = await context.store.sessions.file(ownerId, hash);
	const owner = ownerId === user.id ? user : await context.store.user(ownerId);
	const full = (owner?.storageUsed ?? 0) + size > STORAGE_LIMIT;
	if (known === null && full) throw ownerId === user.id ? storageFull() : ownerFull();

	// As for a cloud file, the contents are stored before the transaction that records them.
	const id = crypto.randomUUID();
	if (known === null) await context.files.put(sessionFileName(ownerId, id), contents, size);
	let kept: string | null = null;
	try {
		kept = await context.store.sessions.addFile(ownerId, session, { id, hash, size }, paths);
	} catch (error) {
		overLimit(error, TOO_MANY);
	} finally {
		if (known === null && kept !== id) await discard(context, ownerId, [id]);
	}
	if (kept === null) throw none();
	return json(200, { hash });
};

/** Whose file it is, and where: any of the person's own, or one of the session `?session=<id>`. */
async function heldFile(context: AccountsContext, request: Request, hash: string) {
	const session = new URL(request.url).searchParams.get("session");
	if (session !== null) {
		const { ownerId } = await readable(context, request, session);
		return { ownerId, file: await context.store.sessions.fileOf(session, hash) };
	}
	const user = await signedIn(context, request);
	return { ownerId: user.id, file: await context.store.sessions.file(user.id, hash) };
}

const readFile: Route = async (context, request, _origin, hash) => {
	const { ownerId, file } = await heldFile(context, request, hash);
	const contents =
		file === null ? null : await context.files.get(sessionFileName(ownerId, file.id));
	if (contents === null) throw new HttpError(404, "NOT_FOUND", "No such file");
	return new Response(contents, { headers: FILE_HEADERS });
};

export const WORK_SESSION_ROUTES: Record<string, Route> = {
	"GET /api/work-sessions": list,
	"GET /api/work-sessions/:id": read,
	"PUT /api/work-sessions/:id": save,
	"PATCH /api/work-sessions/:id": change,
	"DELETE /api/work-sessions/:id": remove,
	"GET /api/session-files/:id": readFile,
	"PUT /api/session-files/:id": addFile,
};
