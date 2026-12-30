export interface Email {
	to: string;
	subject: string;
	/** The lines of the message. The first one is its heading. */
	lines: string[];
}

/** Sends one email, or throws when the email service does not take it. */
export type Mailer = (email: Email) => Promise<void>;

export interface MailSettings {
	/** The Cloudflare account that Email Sending is set up on. */
	accountId: string;
	apiToken: string;
	/** The sender, as `Name <address>` or an address alone, on a domain set up for sending. */
	from: string;
	/** The API to call instead of Cloudflare's, for tests. */
	api?: string;
}

const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";
const EMAIL =
	/^[^\s@<>"',;:\\]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

/** An address as accounts store it: trimmed and lower-cased. Null when it is not an address. */
export function normalizeEmail(value: string): string | null {
	const email = value.trim().toLowerCase();
	return email.length <= 254 && EMAIL.test(email) ? email : null;
}

function sender(from: string): string | { address: string; name: string } {
	const match = /^\s*(.*?)\s*<([^<>]+)>\s*$/.exec(from);
	const name = match?.[1]?.replaceAll('"', "") ?? "";
	if (match?.[2] === undefined) return from.trim();
	return name === "" ? match[2] : { address: match[2], name };
}

const escapeHtml = (text: string) =>
	text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function html(lines: string[]): string {
	const [heading = "", ...rest] = lines;
	const paragraphs = rest.map((line) => `<p style="margin:0 0 12px">${escapeHtml(line)}</p>`);
	return [
		'<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:16px;',
		'line-height:1.5;color:#1a1d21;max-width:480px">',
		`<p style="margin:0 0 16px;font-size:20px;font-weight:600">${escapeHtml(heading)}</p>`,
		...paragraphs,
		"</div>",
	].join("");
}

/** Sends through Cloudflare Email Sending's REST API. */
export function cloudflareMailer(settings: MailSettings): Mailer {
	const url = `${settings.api ?? CLOUDFLARE_API}/accounts/${settings.accountId}/email/sending/send`;
	return async (email) => {
		const response = await fetch(url, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${settings.apiToken}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				to: email.to,
				from: sender(settings.from),
				subject: email.subject,
				text: email.lines.join("\n\n"),
				html: html(email.lines),
			}),
			signal: AbortSignal.timeout(10_000),
		});
		if (!response.ok)
			throw new Error(`The email service answered ${response.status}: ${await response.text()}`);
	};
}

const IGNORE =
	"If this was not you, ignore this email. Nobody can use the address without the code.";

export const emails = {
	signUp: (to: string, code: string): Email => ({
		to,
		subject: `${code} is your Openware code`,
		lines: [
			`Your Openware code is ${code}`,
			"Enter it to finish creating your account. It works for 10 minutes.",
			IGNORE,
		],
	}),
	reset: (to: string, code: string): Email => ({
		to,
		subject: `${code} is your Openware password reset code`,
		lines: [
			`Your Openware code is ${code}`,
			"Enter it to set a new password. It works for 10 minutes.",
			"If this was not you, ignore this email. Your password stays as it is.",
		],
	}),
	newAddress: (to: string, code: string): Email => ({
		to,
		subject: `${code} is your Openware code`,
		lines: [
			`Your Openware code is ${code}`,
			"Enter it to confirm this address for your account. It works for 10 minutes.",
			IGNORE,
		],
	}),
	alreadyRegistered: (to: string, shell: string): Email => ({
		to,
		subject: "You already have an Openware account",
		lines: [
			"You already have an Openware account",
			"Someone, probably you, tried to use this address for a new Openware account. It already belongs to one.",
			`Sign in at ${shell}/account. If you forgot the password, choose "Forgot password?" there.`,
			"If this was not you, ignore this email. Nothing changed.",
		],
	}),
	noAccount: (to: string, shell: string): Email => ({
		to,
		subject: "Openware password reset",
		lines: [
			"No Openware account uses this address",
			"Someone, probably you, asked to reset an Openware password for this address, but no account uses it.",
			`You may have signed up with another address. Sign in or create an account at ${shell}/account.`,
			"If this was not you, ignore this email.",
		],
	}),
	passwordChanged: (to: string): Email => ({
		to,
		subject: "Your Openware password was changed",
		lines: [
			"Your Openware password was changed",
			"Other devices were signed out.",
			'If this was not you, choose "Forgot password?" on the sign-in page to set a new one.',
		],
	}),
	addressChanged: (to: string, next: string): Email => ({
		to,
		subject: "Your Openware email address was changed",
		lines: [
			"Your Openware email address was changed",
			`Your account now uses ${next}. This address no longer signs in.`,
			"If this was not you, sign in and change it back, then set a new password.",
		],
	}),
	shared: (
		to: string,
		from: { name: string; email: string },
		title: string,
		address: string,
	): Email => ({
		to,
		subject: `${from.name} shared "${title.replace(/\s+/g, " ")}" with you`,
		lines: [
			`${from.name} shared a document with you`,
			`${from.name} (${from.email}) invites you to view "${title}" on Openware.`,
			`Open it here: ${address}`,
			`Sign in with this address, ${to}, to see it. If you have no account yet, you can make one for free.`,
			"If you do not know this person, ignore this email.",
		],
	}),
	accountDeleted: (to: string): Email => ({
		to,
		subject: "Your Openware account was deleted",
		lines: [
			"Your Openware account was deleted",
			"Its cloud files, sessions and sign-in details are gone and cannot be brought back. Your account details in our backups are removed within 30 days.",
		],
	}),
};
