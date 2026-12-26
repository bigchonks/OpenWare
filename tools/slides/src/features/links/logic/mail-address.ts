/** An e-mail to write. */
interface Mail {
	readonly email: string;
	/** Its subject, or empty for none. */
	readonly subject: string;
}

const SCHEME = "mailto:";
const SUBJECT = "?subject=";

/** The address of a link that writes an e-mail. */
export function mailAddress({ email, subject }: Mail): string {
	return SCHEME + email + (subject === "" ? "" : SUBJECT + encodeURIComponent(subject));
}
