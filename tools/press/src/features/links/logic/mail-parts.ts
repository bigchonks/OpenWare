const MAIL = /^mailto:([^?]*)(?:\?subject=([^&]*))?$/i;

/** The text that URL encoding stands for, or undefined when it is not well formed. */
function decoded(text: string): string | undefined {
	try {
		return decodeURIComponent(text);
	} catch {
		return undefined;
	}
}

/** The e-mail address and the subject that an address holds, or undefined when it holds anything else too. */
export function mailParts(address: string): { email: string; subject: string } | undefined {
	const [, email, encoded = ""] = MAIL.exec(address) ?? [];
	const subject = decoded(encoded);
	return email === undefined || subject === undefined ? undefined : { email, subject };
}
