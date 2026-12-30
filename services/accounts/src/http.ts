export const SESSION_COOKIE = "openware_session";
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

/** Headers for a file's contents, so a browser never renders them on the shell's origin. */
export const FILE_HEADERS = {
	"Content-Type": "application/octet-stream",
	"Content-Disposition": "attachment",
	"Content-Security-Policy": "sandbox",
	"X-Content-Type-Options": "nosniff",
	"Cache-Control": "private, no-store",
};

export function errorResponse(error: HttpError): Response {
	return json(error.status, { error: { code: error.code, message: error.message } });
}

/** The body size a request declares, or null when it declares none. */
export function contentLength(request: Request): number | null {
	const header = request.headers.get("Content-Length");
	return header !== null && /^\d+$/.test(header) ? Number(header) : null;
}

/**
 * The request's body when it is at most `max` bytes. A larger one is refused by its Content-Length,
 * or as soon as more than `max` bytes have arrived, so it is never held whole.
 */
export async function readLimited(
	request: Request,
	max: number,
	tooLarge: () => HttpError,
): Promise<Uint8Array<ArrayBuffer>> {
	const declared = contentLength(request);
	if (declared !== null && declared > max) throw tooLarge();
	if (request.body === null) return new Uint8Array(0);
	const reader = request.body.getReader();
	let buffer = new Uint8Array(Math.min(max, declared ?? 16 * 1024));
	let length = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return buffer.subarray(0, length);
		const needed = length + value.byteLength;
		if (needed > max) {
			await reader.cancel().catch(() => {});
			throw tooLarge();
		}
		if (needed > buffer.byteLength) {
			const grown = new Uint8Array(Math.min(max, Math.max(buffer.byteLength * 2, needed)));
			grown.set(buffer.subarray(0, length));
			buffer = grown;
		}
		buffer.set(value, length);
		length = needed;
	}
}

/** A JSON object body of at most `max` bytes, 64 KB unless given. */
export async function readJson(
	request: Request,
	max = MAX_JSON_BYTES,
	tooLarge = () => new HttpError(413, "INVALID_REQUEST", "Request too large"),
): Promise<Record<string, unknown>> {
	if (!request.headers.get("Content-Type")?.startsWith("application/json"))
		throw new HttpError(415, "INVALID_REQUEST", "Send JSON");
	const bytes = await readLimited(request, max, tooLarge);
	try {
		const body: unknown = JSON.parse(new TextDecoder().decode(bytes));
		if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Error();
		return body as Record<string, unknown>;
	} catch {
		throw new HttpError(400, "INVALID_REQUEST", "The body must be a JSON object");
	}
}

/** A non-empty string of at most `max` characters. Postgres stores no NUL, so none is accepted. */
export function stringField(body: Record<string, unknown>, name: string, max = 512): string {
	const value = body[name];
	const valid = typeof value === "string" && value.length > 0 && value.length <= max;
	if (!valid || value.includes("\u0000"))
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
