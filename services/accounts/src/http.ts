export const SESSION_COOKIE = "suite_session";
const MAX_JSON_BYTES = 64 * 1024;

export class HttpError extends Error {
	readonly status: number;
	readonly code: string;

	constructor(status: number, code: string, message: string) {
		super(message);
		this.status = status;
		this.code = code;
	}
}

export function json(status: number, body: unknown, headers: HeadersInit = {}): Response {
	const merged = new Headers(headers);
	merged.set("Content-Type", "application/json");
	merged.set("Cache-Control", "no-store");
	return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: merged });
}

export function errorResponse(error: HttpError): Response {
	return json(error.status, { error: { code: error.code, message: error.message } });
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
	if (!request.headers.get("Content-Type")?.startsWith("application/json"))
		throw new HttpError(415, "INVALID_REQUEST", "Send JSON");
	const text = await request.text();
	if (text.length > MAX_JSON_BYTES)
		throw new HttpError(413, "INVALID_REQUEST", "Request too large");
	try {
		const body: unknown = JSON.parse(text);
		if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Error();
		return body as Record<string, unknown>;
	} catch {
		throw new HttpError(400, "INVALID_REQUEST", "The body must be a JSON object");
	}
}

export function stringField(body: Record<string, unknown>, name: string, max = 512): string {
	const value = body[name];
	if (typeof value !== "string" || value.length === 0 || value.length > max)
		throw new HttpError(400, "INVALID_REQUEST", `${name} must be a non-empty string`);
	return value;
}

/**
 * The session cookie's name. Over HTTPS it has the __Host- prefix, so a page on another subdomain
 * of the same site, such as a tool opened on its own, cannot set a session cookie for the shell.
 */
export function sessionCookieName(secure: boolean): string {
	return secure ? `__Host-${SESSION_COOKIE}` : SESSION_COOKIE;
}

/** The session token, or null when there is none or more than one, as a planted cookie adds. */
export function sessionToken(request: Request, secure: boolean): string | null {
	const name = sessionCookieName(secure);
	const tokens = (request.headers.get("Cookie") ?? "").split(";").flatMap((part) => {
		const [key, ...value] = part.trim().split("=");
		return key === name ? [value.join("=")] : [];
	});
	const [token] = tokens;
	return tokens.length === 1 && token !== undefined && token !== "" ? token : null;
}

export function sessionCookie(token: string | null, maxAge: number, secure: boolean): string {
	const attributes = [
		`${sessionCookieName(secure)}=${token ?? ""}`,
		// A __Host- cookie must use the root path.
		secure ? "Path=/" : "Path=/api",
		"HttpOnly",
		"SameSite=Lax",
		`Max-Age=${token === null ? 0 : maxAge}`,
	];
	if (secure) attributes.push("Secure");
	return attributes.join("; ");
}
