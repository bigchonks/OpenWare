/** A failed call to the accounts service at /api, with its status and error code. */
export class ApiError extends Error {
	readonly status: number;
	readonly code: string;

	constructor(status: number, code: string, message: string) {
		super(message);
		this.status = status;
		this.code = code;
	}
}

async function failure(response: Response): Promise<ApiError> {
	try {
		const body = (await response.json()) as { error?: { code?: string; message?: string } };
		return new ApiError(
			response.status,
			body.error?.code ?? "INTERNAL",
			body.error?.message ?? response.statusText,
		);
	} catch {
		return new ApiError(response.status, "UNAVAILABLE", "Accounts are not available");
	}
}

/** Calls the accounts service on the shell's own origin, so the session cookie goes with it. */
export async function api(method: string, path: string, init: RequestInit = {}): Promise<Response> {
	let response: Response;
	try {
		response = await fetch(`/api${path}`, { ...init, method, credentials: "same-origin" });
	} catch {
		throw new ApiError(0, "UNAVAILABLE", "Accounts are not available");
	}
	if (!response.ok) throw await failure(response);
	return response;
}

export async function apiJson<T>(method: string, path: string, body?: unknown): Promise<T> {
	const response = await api(
		method,
		path,
		body === undefined
			? {}
			: { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } },
	);
	return (response.status === 204 ? null : await response.json()) as T;
}
