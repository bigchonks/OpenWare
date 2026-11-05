export const UNREACHABLE = 0;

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
	if (!(error instanceof ApiError)) return String(error);
	if (error.status === UNREACHABLE)
		return `Cannot reach the ${connection.service} at ${connection.baseUrl}.`;
	if (error.status === 401)
		return `The ${connection.service} rejected the token (401). Check the token.`;
	return error.message;
}

interface RequestOptions {
	admin?: boolean;
	method?: "GET" | "POST" | "PUT";
	body?: unknown;
}

async function readJson(response: Response): Promise<unknown> {
	try {
		return await response.json();
	} catch {
		return null;
	}
}

export async function request<T>(
	connection: Connection,
	path: string,
	options: RequestOptions = {},
): Promise<T> {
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
	let response: Response;
	try {
		response = await fetch(`${connection.baseUrl.replace(/\/+$/, "")}${path}`, init);
	} catch (error) {
		throw new ApiError(UNREACHABLE, String(error));
	}
	const body = await readJson(response);
	if (!response.ok) throw new ApiError(response.status, errorDetail(response.status, body));
	return body as T;
}
