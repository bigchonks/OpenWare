import { type AccountsContext, limited, type Route, signedIn } from "./context.ts";
import { FOLDER_DEPTH, FOLDER_LIMIT, FolderError, type FolderProblem } from "./folder-store.ts";
import { HttpError, json, readJson } from "./http.ts";
import { fileName } from "./user-files.ts";

const FOLDER_NAME = 100;

const PROBLEMS: Record<FolderProblem, () => HttpError> = {
	taken: () => new HttpError(409, "CONFLICT", "There is already a folder with that name here"),
	missing: () => new HttpError(404, "NOT_FOUND", "No such folder"),
	"inside-itself": () =>
		new HttpError(400, "INVALID_REQUEST", "A folder cannot be moved into itself"),
	"too-deep": () =>
		new HttpError(400, "INVALID_REQUEST", `Folders can be ${FOLDER_DEPTH} deep at most`),
	"too-many": () =>
		new HttpError(
			413,
			"QUOTA_EXCEEDED",
			`An account can have ${FOLDER_LIMIT.toLocaleString("en-US")} folders`,
		),
};

/** Does the work, with a folder's problem as the answer it stands for. */
export async function withFolders<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		throw error instanceof FolderError ? PROBLEMS[error.problem]() : error;
	}
}

/** The folder a request names in `field`: an id, or null for the top. Undefined when it has none. */
export function folderField(
	body: Record<string, unknown>,
	field: string,
): string | null | undefined {
	const value = body[field];
	if (value === undefined || value === null || typeof value === "string") return value;
	throw new HttpError(400, "INVALID_REQUEST", `${field} must be a folder's id or null`);
}

function nameField(body: Record<string, unknown>): string {
	const name = typeof body.name === "string" ? body.name.trim() : "";
	const good = name !== "" && !name.includes("/") && !name.includes("\u0000");
	if (!good || [...name].length > FOLDER_NAME)
		throw new HttpError(
			400,
			"INVALID_REQUEST",
			`Give the folder a name of 1 to ${FOLDER_NAME} characters, without a slash`,
		);
	return name;
}

async function list(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	return json(200, await context.store.folders.all(user.id));
}

async function create(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	await limited(context, `files:${user.id}`);
	const body = await readJson(request);
	const parent = folderField(body, "parent") ?? null;
	const folder = await withFolders(() =>
		context.store.folders.create(user.id, nameField(body), parent),
	);
	return json(201, folder);
}

const change: Route = async (context, request, _origin, id) => {
	const user = await signedIn(context, request);
	const body = await readJson(request);
	const parent = folderField(body, "parent");
	const folder = await withFolders(() =>
		context.store.folders.change(user.id, id, {
			...(body.name === undefined ? {} : { name: nameField(body) }),
			...(parent === undefined ? {} : { parent }),
		}),
	);
	return json(200, folder);
};

const remove: Route = async (context, request, _origin, id) => {
	const user = await signedIn(context, request);
	await withFolders(() =>
		context.store.folders.delete(user.id, id, (files) =>
			context.files.deleteMany(files.map((file) => fileName(user.id, file))),
		),
	);
	return json(204, null);
};

export const FOLDER_ROUTES: Record<string, Route> = {
	"GET /api/folders": list,
	"POST /api/folders": create,
	"PATCH /api/folders/:id": change,
	"DELETE /api/folders/:id": remove,
};
