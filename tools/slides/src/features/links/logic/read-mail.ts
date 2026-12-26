/** The text of a part of an address, or the part as it is where it is not encoded as addresses are. */
function decoded(part: string): string {
	try {
		return decodeURIComponent(part);
	} catch {
		return part;
	}
}

/** The e-mail address and the subject that an address writes to, or undefined for an address of another kind. */
export function readMail(address: string): { email: string; subject: string } | undefined {
	const [, email, query = ""] = /^mailto:([^?]*)\??(.*)$/i.exec(address) ?? [];
	if (email === undefined) return undefined;
	const subject = /(?:^|&)subject=([^&]*)/i.exec(query)?.[1] ?? "";
	return { email: decoded(email), subject: decoded(subject) };
}
