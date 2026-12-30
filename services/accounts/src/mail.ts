import { emailHtml, emailText } from "./email-layout.ts";

export interface Email {
	to: string;
	subject: string;
	heading: string;
	/** A code to enter, shown large. */
	code?: string;
	/** What it says, a paragraph each. */
	lines: string[];
	/** What it is about, with the path of a picture on the site. */
	card?: { icon: string; title: string; detail: string };
	/** The button. */
	action?: { label: string; address: string };
	/** What to do when the email is not for them, or other small print. */
	note?: string;
}

/** Sends one email, or throws when the email service does not take it. */
export type Mailer = (email: Email) => Promise<void>;

export interface MailSettings {
	/** The Cloudflare account that Email Sending is set up on. */
	accountId: string;
	apiToken: string;
	/** The sender, as `Name <address>` or an address alone, on a domain set up for sending. */
	from: string;
	/** The website, where the pictures in emails are. */
	site: string;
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
				text: emailText(email),
				html: emailHtml(email, settings.site),
			}),
			signal: AbortSignal.timeout(10_000),
		});
		if (!response.ok)
			throw new Error(`The email service answered ${response.status}: ${await response.text()}`);
	};
}

const EXPIRES = "It works for 10 minutes.";
const IGNORE =
	"If this was not you, ignore this email. Nobody can use the address without the code.";

export const emails = {
	signUp: (to: string, code: string): Email => ({
		to,
		subject: `${code} is your Openware code`,
		heading: "Finish creating your account",
		code,
		lines: [`Enter this code on Openware. ${EXPIRES}`],
		note: IGNORE,
	}),
	reset: (to: string, code: string): Email => ({
		to,
		subject: `${code} is your Openware password reset code`,
		heading: "Set a new password",
		code,
		lines: [`Enter this code on Openware. ${EXPIRES}`],
		note: "If this was not you, ignore this email. Your password stays as it is.",
	}),
	newAddress: (to: string, code: string): Email => ({
		to,
		subject: `${code} is your Openware code`,
		heading: "Confirm your new address",
		code,
		lines: [`Enter this code on Openware to use this address for your account. ${EXPIRES}`],
		note: IGNORE,
	}),
	alreadyRegistered: (to: string, shell: string): Email => ({
		to,
		subject: "You already have an Openware account",
		heading: "You already have an account",
		lines: [
			"Someone, probably you, tried to use this address for a new Openware account. It already belongs to one.",
			'If you forgot the password, choose "Forgot password?" when you sign in.',
		],
		action: { label: "Sign in", address: `${shell}/account` },
		note: "If this was not you, ignore this email. Nothing changed.",
	}),
	noAccount: (to: string, shell: string): Email => ({
		to,
		subject: "Openware password reset",
		heading: "No account uses this address",
		lines: [
			"Someone, probably you, asked to reset an Openware password for this address, but no account uses it.",
			"You may have signed up with another address.",
		],
		action: { label: "Sign in or create an account", address: `${shell}/account` },
		note: "If this was not you, ignore this email.",
	}),
	passwordChanged: (to: string): Email => ({
		to,
		subject: "Your Openware password was changed",
		heading: "Your password was changed",
		lines: ["Other devices were signed out."],
		note: 'If this was not you, choose "Forgot password?" on the sign-in page to set a new one.',
	}),
	addressChanged: (to: string, next: string): Email => ({
		to,
		subject: "Your Openware email address was changed",
		heading: "Your email address was changed",
		lines: [`Your account now uses ${next}. This address no longer signs in.`],
		note: "If this was not you, sign in and change it back, then set a new password.",
	}),
	shared: (
		to: string,
		from: { name: string; email: string },
		document: { title: string; tool: string; app: string; role: "view" | "edit" },
		address: string,
	): Email => ({
		to,
		subject: `${from.name} shared "${document.title.replace(/\s+/g, " ")}" with you`,
		heading: `${from.name} shared a document with you`,
		lines: [
			`${from.name} (${from.email}) invites you to ${document.role === "edit" ? "work on it together" : "view it"} on Openware.`,
		],
		card: {
			icon: `/app-icons/${document.tool}.png`,
			title: document.title,
			detail: document.app,
		},
		action: { label: "Open document", address },
		note: `Sign in as ${to} to see it. If you have no account yet, you can make one for free. If you do not know ${from.name}, ignore this email.`,
	}),
	accountDeleted: (to: string): Email => ({
		to,
		subject: "Your Openware account was deleted",
		heading: "Your account was deleted",
		lines: [
			"Its cloud files, sessions and sign-in details are gone and cannot be brought back.",
			"Your account details in our backups are removed within 30 days.",
		],
	}),
};
