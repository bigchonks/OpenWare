/** An address that names how to open it, and not only a port after its host, such as example.com:8080. */
const HAS_SCHEME = /^([a-z][a-z\d+.-]*:\/\/|(mailto|tel|sms):)/i;

/** What an address may not hold as it is: spaces and control characters. */
const UNSAFE = /[\s\p{Cc}]/gu;

/** The address that a person typed, as a link holds it: with http:// where it names no scheme. Empty for none. */
export function webAddress(typed: string): string {
	const address = typed.trim().replace(UNSAFE, encodeURIComponent);
	return address === "" || HAS_SCHEME.test(address) ? address : `http://${address}`;
}
