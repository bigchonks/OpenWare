import type { APIResponse, Locator, Page } from "@playwright/test";
import type { FilePayload } from "./fixtures.ts";

/** The account `signIn` created, as the shell's `openware.user.current()` describes it. */
export interface SignedInUser {
	id: string;
	displayName: string;
	plan: "free" | "openware";
	/** The address and the password that sign in to it. */
	email: string;
	password: string;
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

/** Where the emails of a test are read: the harness's server, or the local stack's stand-ins. */
const MAILBOXES = ["/api/test/mail", "http://127.0.0.1:4179/mail/messages"];
const PASSWORD = "correct horse battery";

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

/** The code in the newest email to an address. Emails are never really sent in tests. */
async function emailedCode(page: Page, email: string): Promise<string> {
	for (const mailbox of MAILBOXES) {
		const response = await page.request
			.get(`${mailbox}?to=${encodeURIComponent(email)}`)
			.catch(() => null);
		if (response?.ok() !== true) continue;
		const emails = (await response.json()) as { text: string }[];
		const code = /\b(\d{6})\b/.exec(emails.at(-1)?.text ?? "")?.[1];
		if (code !== undefined) return code;
	}
	throw new Error("The code of the sign-up was not emailed to a mailbox a test can read");
}

/**
 * Creates a new account and signs the page's browser context in to it. Call it before opening the
 * shell; a page that already shows the shell reloads so it sees the account.
 */
export async function signIn(page: Page, options: SignInOptions = {}): Promise<SignedInUser> {
	const origin = await shellOrigin(page);
	const post = (path: string, data: unknown) =>
		page.request.post(path, { headers: { Origin: origin }, data });
	const email = `${crypto.randomUUID()}@example.com`;
	const displayName = options.name ?? "Test User";
	const { codeId } = await answer<{ codeId: string }>(
		await post("/api/auth/email/sign-up", { displayName, email, password: PASSWORD }),
		"Starting the sign-up",
	);
	const { user } = await answer<{ user: Pick<SignedInUser, "id" | "displayName" | "plan"> }>(
		await post("/api/auth/email/verify", { codeId, code: await emailedCode(page, email) }),
		"Entering the emailed code",
	);
	if (page.url().startsWith("http")) await page.reload();
	return { ...user, email, password: PASSWORD };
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

/**
 * Presses `control`, which has the app open files, and answers with files of this device. For a
 * signed-in page only: Openware asks there whether the files come from the cloud or the device.
 */
export async function openFromDevice(
	page: Page,
	control: Locator,
	files: FilePayload | FilePayload[],
): Promise<void> {
	await control.click();
	const chooser = page.waitForEvent("filechooser");
	await page.getByRole("dialog").getByRole("button", { name: "From this device" }).click();
	await (await chooser).setFiles(files);
}
