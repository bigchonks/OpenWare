import { desktopWindow, windowHeaders } from "./desktop-window.ts";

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

let signedOutListener: (() => void) | undefined;

/** Registers what runs when the service answers that nobody is signed in any more. */
export function onSignedOut(listener: () => void): void {
	signedOutListener = listener;
}

/** The request with the window's token among its headers, or as it is in a browser. */
function withToken(init: RequestInit): RequestInit {
	const held = Object.entries(windowHeaders());
	if (held.length === 0) return init;
	const headers = new Headers(init.headers);
	for (const [name, value] of held) headers.set(name, value);
	return { ...init, headers };
}

/**
 * The request with the Blob it carries read into bytes, for a desktop window: WebKitGTK ends the
 * page when a Blob is posted to the program's address.
 */
async function withBytes(init: RequestInit): Promise<RequestInit> {
	return { ...init, body: await (init.body as Blob).arrayBuffer() };
}

/**
 * Calls the accounts service on the shell's own origin, so the session cookie goes with it. In a
 * desktop window the program passes the call on to the website, and takes it only with its token.
 */
export async function api(method: string, path: string, init: RequestInit = {}): Promise<Response> {
	let response: Response;
	const posted = desktopWindow() !== null && init.body instanceof Blob;
	const request = posted ? await withBytes(init) : init;
	try {
		response = await fetch(`/api${path}`, {
			...withToken(request),
			method,
			credentials: "same-origin",
		});
	} catch {
		throw new ApiError(0, "UNAVAILABLE", "Accounts are not available");
	}
	if (response.ok) return response;
	const error = await failure(response);
	if (error.code === "SIGNED_OUT") signedOutListener?.();
	throw error;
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
