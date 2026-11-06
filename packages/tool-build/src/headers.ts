export type Headers = Record<string, string>;

const DENIED = [
	"accelerometer",
	"camera",
	"display-capture",
	"geolocation",
	"gyroscope",
	"hid",
	"magnetometer",
	"microphone",
	"midi",
	"payment",
	"serial",
	"usb",
];

const deny = (features: string[]) => features.map((feature) => `${feature}=()`);

/** Tools never use passkeys: accounts live in the shell (D35). */
const TOOL_PERMISSIONS = deny([
	...DENIED,
	"publickey-credentials-create",
	"publickey-credentials-get",
]).join(", ");

/** The shell signs users in with passkeys, on its own origin only. */
const SHELL_PERMISSIONS = [
	...deny(DENIED),
	"publickey-credentials-create=(self)",
	"publickey-credentials-get=(self)",
].join(", ");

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
		// The sandboxed frame has an opaque origin, so its module scripts and wasm load as CORS requests.
		"Access-Control-Allow-Origin": "*",
		"Cross-Origin-Resource-Policy": "cross-origin",
		"X-Content-Type-Options": "nosniff",
		"Referrer-Policy": "no-referrer",
		"Permissions-Policy": TOOL_PERMISSIONS,
	};
}

/**
 * Response headers for the shell. `toolSources` are the CSP sources of the tool origins it may frame,
 * such as https://*.tools.example, or several origins separated by spaces.
 */
export function shellHeaders(toolSources: string): Headers {
	const csp = [
		"default-src 'self'",
		"script-src 'self'",
		"style-src 'self'",
		"img-src 'self' data: blob:",
		"connect-src 'self'",
		`frame-src ${toolSources}`,
		"object-src 'none'",
		"form-action 'none'",
		"base-uri 'none'",
		"frame-ancestors 'none'",
	].join("; ");
	return {
		"Content-Security-Policy": csp,
		"X-Content-Type-Options": "nosniff",
		"Referrer-Policy": "strict-origin-when-cross-origin",
		"Permissions-Policy": SHELL_PERMISSIONS,
	};
}
