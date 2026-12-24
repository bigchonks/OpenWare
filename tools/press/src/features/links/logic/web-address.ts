/** The schemes of the addresses that Press opens. */
const OPENED = new Set(["http", "https", "mailto"]);

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
/** A host with a port, whose name before the colon is no scheme. */
const HOST_WITH_PORT = /^(?:localhost|[^\s/:@]+\.[^\s/:@]+):\d{1,5}(?:[/?#]|$)/i;

/** A web address as typed, with http:// where it has no scheme, or undefined for a scheme that Press does not open. */
export function webAddress(typed: string): string | undefined {
	const scheme = HOST_WITH_PORT.test(typed) ? undefined : SCHEME.exec(typed)?.[1];
	if (scheme === undefined) return `http://${typed}`;
	return OPENED.has(scheme.toLowerCase()) ? typed : undefined;
}
