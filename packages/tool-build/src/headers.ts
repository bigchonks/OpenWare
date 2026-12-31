export type Headers = Record<string, string>;

const DENIED = [
	"accelerometer",
	"camera",
	"display-capture",
	"geolocation",
	"gyroscope",
	"hid",
	"magnetometer",
	"midi",
	"payment",
	"publickey-credentials-create",
	"publickey-credentials-get",
	"serial",
	"usb",
];

const deny = (features: string[]) => features.map((feature) => `${feature}=()`);

/** The header that names everything a page may connect to, by any means. */
export const CONNECTIONS = "Connection-Allowlist";

/** What the shell uses: the microphone, for the apps that may record (apps/shell/src/services/microphone.ts). */
const SHELL_PERMISSIONS = [...deny(DENIED), "microphone=(self)"].join(", ");

/** What a tool uses: nothing. The shell records for it, so a tool never holds the microphone. */
const TOOL_PERMISSIONS = deny([...DENIED, "microphone"]).join(", ");

/**
 * Tells browsers to use only https for an origin that is configured with it, for a year. Origins
 * of a local http stack get no header. Subdomains are left out: a deployment may share its domain.
 */
function transportSecurity(origin: string): Headers {
	return origin.startsWith("https://") ? { "Strict-Transport-Security": "max-age=31536000" } : {};
}

/**
 * Response headers for every file served from a tool origin. The tool's origin is named next to
 * 'self' because WebKit does not match 'self' inside an opaque-origin sandboxed frame.
 */
export function toolHeaders(toolOrigin: string, shellOrigin: string): Headers {
	const self = `'self' ${toolOrigin}`;
	const csp = [
		"default-src 'none'",
		`script-src ${self} 'wasm-unsafe-eval'`,
		`style-src ${self} 'unsafe-inline'`,
		`img-src ${self} data: blob:`,
		`media-src ${self} blob:`,
		`font-src ${self}`,
		`connect-src ${self}`,
		`worker-src ${self} blob:`,
		"form-action 'none'",
		"base-uri 'none'",
		`frame-ancestors ${shellOrigin}`,
	].join("; ");
	return {
		"Content-Security-Policy": csp,
		// No content policy covers a peer connection (WebRTC), which could send what a tool reads to
		// any address. This does, in Chromium from version 152. Other browsers do not know it yet.
		[CONNECTIONS]: "(response-origin)",
		// The sandboxed frame has an opaque origin, so its module scripts and wasm load as CORS requests.
		"Access-Control-Allow-Origin": "*",
		"Cross-Origin-Resource-Policy": "cross-origin",
		"X-Content-Type-Options": "nosniff",
		"Referrer-Policy": "no-referrer",
		"Permissions-Policy": TOOL_PERMISSIONS,
		...transportSecurity(toolOrigin),
	};
}

/**
 * Response headers for the shell, served at `shellOrigin`. `toolSources` are the CSP sources of the
 * tool origins it may frame, such as https://*.tools.example, several origins separated by spaces, or
 * 'none'. Next to them it frames its own blobs: a PDF an app prints (apps/shell/src/services/print.ts).
 */
export function shellHeaders(toolSources: string, shellOrigin: string): Headers {
	const frames = toolSources === "'none'" ? toolSources : `${toolSources} blob:`;
	const csp = [
		"default-src 'self'",
		"script-src 'self'",
		"style-src 'self'",
		"img-src 'self' data: blob:",
		"connect-src 'self'",
		`frame-src ${frames}`,
		"object-src 'none'",
		"form-action 'none'",
		"base-uri 'none'",
		"frame-ancestors 'none'",
	].join("; ");
	return {
		"Content-Security-Policy": csp,
		// The shell opens no windows. Cut off from a page that opened it, neither that page nor a
		// tool's frame can reach the other window through `opener`.
		"Cross-Origin-Opener-Policy": "same-origin",
		"X-Content-Type-Options": "nosniff",
		"Referrer-Policy": "strict-origin-when-cross-origin",
		"Permissions-Policy": SHELL_PERMISSIONS,
		...transportSecurity(shellOrigin),
	};
}
