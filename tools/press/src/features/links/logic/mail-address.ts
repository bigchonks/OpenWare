const SCHEME = /^mailto:/i;

/** The address that a link to an e-mail address opens, with the e-mail's subject where it has one. */
export function mailAddress(email: string, subject: string): string {
	const query = subject === "" ? "" : `?subject=${encodeURIComponent(subject.toWellFormed())}`;
	return `mailto:${email.replace(SCHEME, "")}${query}`;
}
