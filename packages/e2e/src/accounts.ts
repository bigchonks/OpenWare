import type { APIResponse, Page } from "@playwright/test";
import type { FilePayload } from "./fixtures.ts";
import { type CreationOptions, SoftAuthenticator } from "./soft-authenticator.ts";

/** The account `signIn` created, as the shell's `openware.user.current()` describes it. */
export interface SignedInUser {
	id: string;
	displayName: string;
	plan: "free" | "openware";
	/** The account's ten one-time recovery codes. */
	recoveryCodes: string[];
}

export interface SignInOptions {
	/** The account's display name. Defaults to "Test User". */
	name?: string;
}

/** A file in the signed-in account's cloud storage. */
export interface CloudFileInfo {
	id: string;
	name: string;
	type: string;
	size: number;
	modifiedAt: number;
}

interface SignUpStarted {
	challengeId: string;
	options: CreationOptions & { rp: { id: string } };
}

interface SignUpDone {
	user: Omit<SignedInUser, "recoveryCodes">;
	recoveryCodes: string[];
}

async function answer<T>(response: APIResponse, step: string): Promise<T> {
	if (!response.ok()) {
		throw new Error(`${step} failed with ${response.status()}: ${await response.text()}`);
	}
	return (await response.json()) as T;
}

/**
 * The shell origin the page's requests go to. The accounts API refuses changes without it in
 * Origin, as browsers send it.
 */
async function shellOrigin(page: Page): Promise<string> {
	const response = await page.request.get("/api/me");
	if (!response.ok()) {
		throw new Error(
			`Accounts are not available at ${response.url()} (${response.status()}: ${await response.text()}). Signing in needs the accounts service, which the local stack and the harness run.`,
		);
	}
	return new URL(response.url()).origin;
}

/**
 * Creates a new account with a software passkey and signs the page's browser context in to it. Call
 * it before opening the shell; a page that already shows the shell reloads so it sees the account.
 */
export async function signIn(page: Page, options: SignInOptions = {}): Promise<SignedInUser> {
	const origin = await shellOrigin(page);
	const post = (path: string, data: unknown) =>
		page.request.post(path, { headers: { Origin: origin }, data });
	const started = await answer<SignUpStarted>(
		await post("/api/auth/register/options", { displayName: options.name ?? "Test User" }),
		"Starting the sign-up",
	);
	const passkey = new SoftAuthenticator(started.options.rp.id, origin);
	const done = await answer<SignUpDone>(
		await post("/api/auth/register/verify", {
			challengeId: started.challengeId,
			response: await passkey.create(started.options),
		}),
		"Verifying the passkey",
	);
	if (page.url().startsWith("http")) await page.reload();
	return { ...done.user, recoveryCodes: done.recoveryCodes };
}

/** Saves a file to the signed-in account's cloud storage, as an app's `cloud.save` call would. */
export async function addCloudFile(page: Page, file: FilePayload): Promise<CloudFileInfo> {
	const response = await page.request.post("/api/files", {
		headers: {
			Origin: await shellOrigin(page),
			"Content-Type": file.mimeType,
			"X-File-Name": encodeURIComponent(file.name),
		},
		data: file.buffer,
	});
	return answer<CloudFileInfo>(response, `Saving ${file.name} to the cloud`);
}
