export const UNREACHABLE = 0;
/** No answer within the time allowed. A change sent this way may still have been made. */
export const TIMED_OUT = -1;

export const READ_TIMEOUT_MS = 30_000;
/** Changes get longer: cutting one off leaves the owner unsure whether it was made. */
export const WRITE_TIMEOUT_MS = 60_000;

/** Where requests go: the coordinator or the release service. */
export interface Connection {
	baseUrl: string;
	token: string;
	service: string;
}

export class ApiError extends Error {
	readonly status: number;

	constructor(status: number, message: string) {
		super(message);
		this.name = "ApiError";
		this.status = status;
	}
}

function validationMessages(detail: unknown[]): string[] {
	return detail.flatMap((item) => {
		const message = (item as { msg?: unknown } | null)?.msg;
		return typeof message === "string" ? [message] : [];
	});
}

/** The coordinator answers errors as `detail`, the release service as `error`. */
export function errorDetail(status: number, body: unknown): string {
	const { detail, error } = (body ?? {}) as { detail?: unknown; error?: unknown };
	if (typeof detail === "string" && detail !== "") return detail;
	if (typeof error === "string" && error !== "") return error;
	if (Array.isArray(detail)) {
		const messages = validationMessages(detail);
		if (messages.length > 0) return messages.join("; ");
	}
	return `Request failed with status ${status}`;
}

export function describeFailure(error: unknown, connection: Connection): string {
	if (!(error instanceof ApiError)) return error instanceof Error ? error.message : String(error);
	if (error.status === UNREACHABLE)
		return `Cannot reach the ${connection.service} at ${connection.baseUrl}.`;
	if (error.status === TIMED_OUT)
		return `The ${connection.service} at ${connection.baseUrl} did not answer in time.`;
	if (error.status === 401)
		return `The ${connection.service} no longer accepts the owner key. Sign out, then sign in again.`;
	return error.message;
}

interface RequestOptions {
	admin?: boolean;
	method?: "GET" | "POST" | "PUT" | "DELETE";
	body?: unknown;
}

function requestInit(connection: Connection, options: RequestOptions): RequestInit {
	const headers: Record<string, string> = {};
	if (options.admin === true) headers.Authorization = `Bearer ${connection.token}`;
	if (options.body !== undefined) headers["Content-Type"] = "application/json";
	const init: RequestInit = { headers };
	if (options.body !== undefined) {
		init.method = options.method ?? "POST";
		init.body = JSON.stringify(options.body);
	} else if (options.method !== undefined) {
		init.method = options.method;
	}
	return init;
}

/** The answer's JSON. An error answer may carry none; a successful one always does. */
async function readBody(response: Response, connection: Connection): Promise<unknown> {
	try {
		return await response.json();
	} catch (error) {
		if (!response.ok) return null;
		// Anything but a parse failure is the connection ending before the answer did.
		if (!(error instanceof Error && error.name === "SyntaxError")) throw error;
		throw new ApiError(
			response.status,
			`The ${connection.service} did not answer with JSON; check its URL.`,
		);
	}
}

export async function request<T>(
	connection: Connection,
	path: string,
	options: RequestOptions = {},
): Promise<T> {
	const controller = new AbortController();
	const init = { ...requestInit(connection, options), signal: controller.signal };
	const changes = init.method !== undefined && init.method !== "GET";
	const timer = setTimeout(() => controller.abort(), changes ? WRITE_TIMEOUT_MS : READ_TIMEOUT_MS);
	try {
		const response = await fetch(`${connection.baseUrl.replace(/\/+$/, "")}${path}`, init);
		const body = await readBody(response, connection);
		if (!response.ok) throw new ApiError(response.status, errorDetail(response.status, body));
		return body as T;
	} catch (error) {
		// Aborting is how the timeout ends a request, wherever in the answer it had got to.
		if (controller.signal.aborted) throw new ApiError(TIMED_OUT, `No answer from ${path} in time`);
		throw error instanceof ApiError ? error : new ApiError(UNREACHABLE, String(error));
	} finally {
		clearTimeout(timer);
	}
}
