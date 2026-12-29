import type { EnvironmentConfig } from "@openware/platform/environments";
import {
	type AccountsContext,
	currentToken,
	publicUser,
	type Route,
	sessionStarted,
	signedIn,
} from "./context.ts";
import { newEmailCode, sha256Hex } from "./crypto.ts";
import { HttpError, json, readJson, stringField } from "./http.ts";
import { type Email, emails, type Mailer, normalizeEmail } from "./mail.ts";
import {
	hashPassword,
	MAX_PASSWORD,
	MIN_PASSWORD,
	spendPasswordCheck,
	verifyPassword,
} from "./password.ts";
import { type EmailCode, type EmailCodeKind, EmailTakenError, type User } from "./store.ts";

const wrongCredentials = () =>
	new HttpError(400, "VERIFICATION_FAILED", "Wrong email address or password");
const lockedOut = () =>
	new HttpError(
		429,
		"RATE_LIMITED",
		"Too many wrong passwords. Try again in 15 minutes, or reset your password",
	);
const addressTaken = () => new HttpError(409, "CONFLICT", "That address already has an account");

function mailer(context: AccountsContext): Mailer {
	if (context.mail === undefined)
		throw new HttpError(404, "UNAVAILABLE", "Email sign-in is not available");
	return context.mail;
}

/** Sends an email the request depends on. */
async function send(context: AccountsContext, email: Email): Promise<void> {
	try {
		await mailer(context)(email);
	} catch (error) {
		console.error("Email not sent:", error);
		throw new HttpError(503, "UNAVAILABLE", "The email could not be sent. Try again later");
	}
}

/** Sends a notice nothing waits for: a failure is logged and the request goes on. */
export async function notify(context: AccountsContext, email: Email): Promise<void> {
	await context.mail?.(email).catch((error: unknown) => console.error("Notice not sent:", error));
}

function emailField(body: Record<string, unknown>): string {
	const email = normalizeEmail(stringField(body, "email", 254));
	if (email === null) throw new HttpError(400, "INVALID_REQUEST", "Enter a valid email address");
	return email;
}

/** A new password: long enough, not the address itself and not on a list of breached ones. */
async function newPassword(
	context: AccountsContext,
	body: Record<string, unknown>,
	email: string | null,
): Promise<string> {
	const password = body.password;
	const weak = (message: string) => new HttpError(400, "WEAK_PASSWORD", message);
	if (typeof password !== "string" || password.length < MIN_PASSWORD)
		throw weak(`Use at least ${MIN_PASSWORD} characters`);
	if (password.length > MAX_PASSWORD || password.includes("\u0000"))
		throw weak(`Use at most ${MAX_PASSWORD} characters`);
	if (email !== null && password.toLowerCase() === email)
		throw weak("Do not use your email address as the password");
	if ((await context.breached?.(password)) === true)
		throw weak("This password has appeared in a data breach. Choose another one");
	return password;
}

function displayNameField(body: Record<string, unknown>): string {
	const displayName = stringField(body, "displayName", 64).trim();
	if (displayName === "") throw new HttpError(400, "INVALID_REQUEST", "Give a name");
	return displayName;
}

/** Records and sends a code, or the email that stands in for one that would complete nothing. */
async function sendCode(
	context: AccountsContext,
	request: {
		kind: EmailCodeKind;
		email: string;
		/** What the code completes, or null when nothing does and `instead` is sent. */
		details: Omit<EmailCode, "email"> | null;
		message: (to: string, code: string) => Email;
		instead: Email;
	},
): Promise<Response> {
	const code = newEmailCode();
	const { kind, email, details } = request;
	const id = await context.store.createEmailCode(kind, email, {
		codeHash: details === null ? null : await sha256Hex(code),
		...(details?.userId == null ? {} : { userId: details.userId }),
		...(details?.displayName == null ? {} : { displayName: details.displayName }),
		...(details?.passwordHash == null ? {} : { passwordHash: details.passwordHash }),
	});
	if (id === null)
		throw new HttpError(
			429,
			"RATE_LIMITED",
			"Too many codes were sent to this address. Try again in an hour",
		);
	await send(context, details === null ? request.instead : request.message(email, code));
	return json(200, { codeId: id });
}

/** The details of the code a request answers with, or the error that says why it does not work. */
async function takeCode(
	context: AccountsContext,
	body: Record<string, unknown>,
	kind: EmailCodeKind,
): Promise<EmailCode> {
	const code = stringField(body, "code", 32).replaceAll(/\D/g, "");
	const taken = await context.store.takeEmailCode(
		stringField(body, "codeId"),
		kind,
		await sha256Hex(code),
	);
	if (taken === null)
		throw new HttpError(400, "CODE_EXPIRED", "That code no longer works. Ask for a new one");
	if (taken === "wrong") throw new HttpError(400, "VERIFICATION_FAILED", "That code is not right");
	return taken;
}

/**
 * Starts a sign-up with an address and a password. The account is created once the emailed code
 * comes back. An address that already has an account gets an email saying so, and the answer is
 * the same, so it does not tell whether an address is in use.
 */
async function signUp(context: AccountsContext, request: Request, origin: EnvironmentConfig) {
	mailer(context);
	const body = await readJson(request);
	const displayName = displayNameField(body);
	const email = emailField(body);
	const passwordHash = await hashPassword(
		await newPassword(context, body, email),
		context.passwordCost,
	);
	const existing = await context.store.userByEmail(email);
	return sendCode(context, {
		kind: "sign-up",
		email,
		details: existing === null ? { userId: null, displayName, passwordHash } : null,
		message: emails.signUp,
		instead: emails.alreadyRegistered(email, origin.shell_origin),
	});
}

async function signUpVerify(context: AccountsContext, request: Request): Promise<Response> {
	const sent = await takeCode(context, await readJson(request), "sign-up");
	if (sent.displayName === null || sent.passwordHash === null)
		throw new HttpError(400, "CODE_EXPIRED", "That code no longer works. Ask for a new one");
	try {
		const { user, token } = await context.store.createEmailAccount(
			{ displayName: sent.displayName, email: sent.email, passwordHash: sent.passwordHash },
			currentToken(context, request),
		);
		return sessionStarted(context, token, { user: publicUser(user) });
	} catch (error) {
		if (error instanceof EmailTakenError) throw addressTaken();
		throw error;
	}
}

/** The user a right password signs in. A wrong one counts towards the account's lock. */
async function passwordUser(
	context: AccountsContext,
	email: string | null,
	password: string,
): Promise<User> {
	const account = email === null ? null : await context.store.passwordAccount(email);
	if (account === null || account.hash === null) {
		await spendPasswordCheck(password, context.passwordCost);
		throw wrongCredentials();
	}
	if (account.locked) throw lockedOut();
	if (!(await verifyPassword(password, account.hash))) {
		await context.store.passwordFailed(account.user.id);
		throw wrongCredentials();
	}
	await context.store.passwordSucceeded(account.user.id);
	return account.user;
}

/** Checks the password an account with one gives, in the field `name`, before a change to it. */
export async function confirmPassword(
	context: AccountsContext,
	user: User,
	body: Record<string, unknown>,
	name: string,
): Promise<void> {
	await passwordUser(context, user.email, stringField(body, name, MAX_PASSWORD));
}

async function passwordLogin(context: AccountsContext, request: Request): Promise<Response> {
	const body = await readJson(request);
	const email = normalizeEmail(stringField(body, "email", 254));
	const user = await passwordUser(context, email, stringField(body, "password", MAX_PASSWORD));
	const token = await context.store.createSession(user.id, currentToken(context, request));
	return sessionStarted(context, token, { user: publicUser(user) });
}

/** Sends a reset code to an address with an account, and an email saying so to any other. */
async function resetStart(context: AccountsContext, request: Request, origin: EnvironmentConfig) {
	mailer(context);
	const email = emailField(await readJson(request));
	const user = await context.store.userByEmail(email);
	return sendCode(context, {
		kind: "reset",
		email,
		details: user === null ? null : { userId: user.id, displayName: null, passwordHash: null },
		message: emails.reset,
		instead: emails.noAccount(email, origin.shell_origin),
	});
}

/** A reset signs in with the new password and ends every other session of the account. */
async function resetVerify(context: AccountsContext, request: Request): Promise<Response> {
	const body = await readJson(request);
	const password = await newPassword(context, body, null);
	const sent = await takeCode(context, body, "reset");
	const reset =
		sent.userId === null
			? null
			: await context.store.resetPassword(
					sent.userId,
					await hashPassword(password, context.passwordCost),
					currentToken(context, request),
				);
	if (reset === null)
		throw new HttpError(400, "CODE_EXPIRED", "That code no longer works. Ask for a new one");
	await notify(context, emails.passwordChanged(sent.email));
	return sessionStarted(context, reset.token, { user: publicUser(reset.user) });
}

/** Sets a password, or changes it once the current one is given. Other sessions end. */
async function setPassword(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	const body = await readJson(request);
	if (user.hasPassword) await confirmPassword(context, user, body, "current");
	const password = await newPassword(context, body, user.email);
	await context.store.setPassword(
		user.id,
		await hashPassword(password, context.passwordCost),
		currentToken(context, request),
	);
	if (user.hasPassword) await notify(context, emails.passwordChanged(user.email));
	return json(204, null);
}

/** Sends a code to the address an account wants. An account with a password gives it first. */
async function emailStart(context: AccountsContext, request: Request, origin: EnvironmentConfig) {
	const user = await signedIn(context, request);
	mailer(context);
	const body = await readJson(request);
	const email = emailField(body);
	if (email === user.email)
		throw new HttpError(400, "INVALID_REQUEST", "That is already your address");
	if (user.hasPassword) await confirmPassword(context, user, body, "password");
	const owner = await context.store.userByEmail(email);
	return sendCode(context, {
		kind: "email",
		email,
		details: owner === null ? { userId: user.id, displayName: null, passwordHash: null } : null,
		message: emails.newAddress,
		instead: emails.alreadyRegistered(email, origin.shell_origin),
	});
}

async function emailVerify(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	const sent = await takeCode(context, await readJson(request), "email");
	if (sent.userId !== user.id)
		throw new HttpError(400, "CODE_EXPIRED", "That code no longer works. Ask for a new one");
	try {
		await context.store.setEmail(user.id, sent.email);
	} catch (error) {
		if (error instanceof EmailTakenError) throw addressTaken();
		throw error;
	}
	await notify(context, emails.addressChanged(user.email, sent.email));
	return json(204, null);
}

export const EMAIL_ROUTES: Record<string, Route> = {
	"POST /api/auth/email/sign-up": signUp,
	"POST /api/auth/email/verify": signUpVerify,
	"POST /api/auth/password/login": passwordLogin,
	"POST /api/auth/password/reset": resetStart,
	"POST /api/auth/password/reset/verify": resetVerify,
	"PUT /api/account/password": setPassword,
	"POST /api/account/email": emailStart,
	"POST /api/account/email/verify": emailVerify,
};
