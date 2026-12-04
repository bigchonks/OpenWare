import { beforeAll, describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../src/password.ts";
import { EMAIL_CODE_ATTEMPTS, EMAIL_CODES_PER_HOUR, PASSWORD_ATTEMPTS } from "../src/store.ts";
import { Browser, ORIGIN, STAGING, type TestApi, testApi } from "./api.ts";

let api: TestApi;
let count = 0;
const PASSWORD = "correct horse battery";

/** An address no other test uses. */
const address = (name = "user") => `${name}-${++count}@example.com`;

beforeAll(async () => {
	api = await testApi();
});

describe("passwords", () => {
	it("stores a salted scrypt hash that only the password matches", async () => {
		const stored = await hashPassword(PASSWORD);
		expect(stored).toMatch(/^scrypt\$32768\$8\$3\$/);
		expect(stored).not.toBe(await hashPassword(PASSWORD));
		expect(await verifyPassword(PASSWORD, stored)).toBe(true);
		expect(await verifyPassword(`${PASSWORD} `, stored)).toBe(false);
		expect(await verifyPassword(PASSWORD, "plain")).toBe(false);
	});
});

describe("signing up with an address and a password", () => {
	it("creates the account once the emailed code comes back", async () => {
		const browser = new Browser(api);
		const email = address("Ada");
		const started = await browser.request("POST", "/api/auth/email/sign-up", {
			displayName: "Ada",
			email: ` ${email.toUpperCase()} `,
			password: PASSWORD,
		});
		expect(started.status).toBe(200);
		const { codeId } = await started.json();
		expect((await browser.json("GET", "/api/me")).user).toBeNull();
		const [sent] = api.fixtures.mailbox(email);
		expect(sent).toMatchObject({ from: { address: "no-reply@openware.test", name: "Openware" } });
		expect(sent?.subject).toBe(`${browser.code(email)} is your Openware code`);

		const done = await browser.request("POST", "/api/auth/email/verify", {
			codeId,
			code: browser.code(email),
		});
		expect(done.status).toBe(200);
		expect(await browser.json("GET", "/api/me")).toMatchObject({
			user: { displayName: "Ada", plan: "free" },
			methods: { email: true, google: true },
			email: email.toLowerCase(),
			hasPassword: true,
			google: null,
			recoveryCodesLeft: 0,
		});
		const reused = await browser.request("POST", "/api/auth/email/verify", {
			codeId,
			code: browser.code(email),
		});
		expect(reused.status).toBe(400);
	});

	it("counts wrong codes and ends the code after too many", async () => {
		const browser = new Browser(api);
		const email = address();
		const { codeId } = await browser.json("POST", "/api/auth/email/sign-up", {
			displayName: "Ada",
			email,
			password: PASSWORD,
		});
		const right = browser.code(email);
		const wrong = right === "000000" ? "111111" : "000000";
		for (let attempt = 0; attempt < EMAIL_CODE_ATTEMPTS; attempt++) {
			const body = await browser.json("POST", "/api/auth/email/verify", { codeId, code: wrong });
			expect(body.error.code).toBe("VERIFICATION_FAILED");
		}
		const late = await browser.json("POST", "/api/auth/email/verify", { codeId, code: right });
		expect(late.error.code).toBe("CODE_EXPIRED");
		expect(browser.cookie).toBe("");
	});

	it("lets only the newest code for an address work", async () => {
		const browser = new Browser(api);
		const email = address();
		const details = { displayName: "Ada", email, password: PASSWORD };
		const first = await browser.json("POST", "/api/auth/email/sign-up", details);
		const firstCode = browser.code(email);
		const second = await browser.json("POST", "/api/auth/email/sign-up", details);
		const old = await browser.request("POST", "/api/auth/email/verify", {
			codeId: first.codeId,
			code: firstCode,
		});
		expect(old.status).toBe(400);
		const current = await browser.request("POST", "/api/auth/email/verify", {
			codeId: second.codeId,
			code: browser.code(email),
		});
		expect(current.status).toBe(200);
	});

	it("answers the same for an address that has an account, and emails its owner", async () => {
		const email = address();
		await new Browser(api).signUpWithEmail(email, PASSWORD);
		const browser = new Browser(api);
		const started = await browser.request("POST", "/api/auth/email/sign-up", {
			displayName: "Eve",
			email,
			password: "another password",
		});
		expect(started.status).toBe(200);
		const { codeId } = await started.json();
		const notice = api.fixtures.mailbox(email).at(-1);
		expect(notice?.subject).toBe("You already have an Openware account");
		expect(notice?.text).toContain(`${ORIGIN}/account`);
		const guess = await browser.json("POST", "/api/auth/email/verify", { codeId, code: "123456" });
		expect(guess.error.code).toBe("VERIFICATION_FAILED");
		expect((await browser.signInWithPassword(email, "another password")).status).toBe(400);
	});

	it("refuses weak, breached and malformed input", async () => {
		const browser = new Browser(api);
		const attempt = async (fields: Record<string, unknown>) => {
			const body = { displayName: "Ada", email: address(), password: PASSWORD, ...fields };
			return (await browser.json("POST", "/api/auth/email/sign-up", body)).error?.code;
		};
		expect(await attempt({ password: "short" })).toBe("WEAK_PASSWORD");
		expect(await attempt({ password: "password123" })).toBe("WEAK_PASSWORD");
		expect(await attempt({ password: "x".repeat(129) })).toBe("WEAK_PASSWORD");
		const own = address();
		expect(await attempt({ email: own, password: own })).toBe("WEAK_PASSWORD");
		expect(await attempt({ email: "not-an-address" })).toBe("INVALID_REQUEST");
		expect(await attempt({ email: "a@b" })).toBe("INVALID_REQUEST");
		expect(await attempt({ displayName: "  " })).toBe("INVALID_REQUEST");
		expect(await attempt({})).toBeUndefined();
	});

	it("limits the codes one address is sent in an hour", async () => {
		const browser = new Browser(api);
		const details = { displayName: "Ada", email: address(), password: PASSWORD };
		for (let sent = 0; sent < EMAIL_CODES_PER_HOUR; sent++)
			expect((await browser.request("POST", "/api/auth/email/sign-up", details)).status).toBe(200);
		const over = await browser.request("POST", "/api/auth/email/sign-up", details);
		expect(over.status).toBe(429);
		expect(api.fixtures.mailbox(details.email)).toHaveLength(EMAIL_CODES_PER_HOUR);
	});

	it("says so when the email cannot be sent, or email is not set up", async () => {
		const browser = new Browser(api);
		const details = { displayName: "Ada", email: address("bounce"), password: PASSWORD };
		expect((await browser.request("POST", "/api/auth/email/sign-up", details)).status).toBe(503);
		const { mail, ...without } = api.context;
		api.context = without;
		try {
			const off = await browser.request("POST", "/api/auth/email/sign-up", details);
			expect(off.status).toBe(404);
			expect((await browser.json("GET", "/api/me")).methods).toEqual({
				email: false,
				google: true,
			});
		} finally {
			api.context = { ...without, ...(mail === undefined ? {} : { mail }) };
		}
	});
});

describe("signing in with a password", () => {
	it("signs in with the right password, whatever the case of the address", async () => {
		const email = address("Grace");
		await new Browser(api).signUpWithEmail(email, PASSWORD, "Grace");
		const browser = new Browser(api);
		const response = await browser.signInWithPassword(email.toUpperCase(), PASSWORD);
		expect(response.status).toBe(200);
		expect((await response.json()).user.displayName).toBe("Grace");
		expect((await browser.json("GET", "/api/me")).user.displayName).toBe("Grace");
	});

	it("gives one answer for a wrong password and an unknown address", async () => {
		const email = address();
		await new Browser(api).signUpWithEmail(email, PASSWORD);
		const browser = new Browser(api);
		const wrong = await browser.signInWithPassword(email, "not the password");
		const unknown = await browser.signInWithPassword(address(), PASSWORD);
		const malformed = await browser.signInWithPassword("nobody", PASSWORD);
		expect(wrong.status).toBe(400);
		const answer = await wrong.json();
		expect(await unknown.json()).toEqual(answer);
		expect(await malformed.json()).toEqual(answer);
		expect(browser.cookie).toBe("");
	});

	it("takes no more passwords for a while after too many wrong ones", async () => {
		const email = address();
		await new Browser(api).signUpWithEmail(email, PASSWORD);
		const browser = new Browser(api);
		for (let attempt = 0; attempt < PASSWORD_ATTEMPTS; attempt++)
			expect((await browser.signInWithPassword(email, "wrong password")).status).toBe(400);
		expect((await browser.signInWithPassword(email, PASSWORD)).status).toBe(429);
		// The lock ends by itself: here the clock is moved instead.
		await api.sql`
			UPDATE users SET password_failed_at = now() - interval '16 minutes' WHERE email = ${email}`;
		expect((await browser.signInWithPassword(email, PASSWORD)).status).toBe(200);
		expect((await browser.signInWithPassword(email, "wrong password")).status).toBe(400);
		expect((await browser.signInWithPassword(email, PASSWORD)).status).toBe(200);
	});
});

describe("resetting a password", () => {
	it("sets a new password with the emailed code and ends the other sessions", async () => {
		const email = address();
		const old = new Browser(api);
		await old.signUpWithEmail(email, PASSWORD);
		const browser = new Browser(api);
		const { codeId } = await browser.json("POST", "/api/auth/password/reset", { email });
		expect(api.fixtures.mailbox(email).at(-1)?.subject).toContain("password reset code");
		const weak = await browser.json("POST", "/api/auth/password/reset/verify", {
			codeId,
			code: browser.code(email),
			password: "short",
		});
		expect(weak.error.code).toBe("WEAK_PASSWORD");
		const done = await browser.request("POST", "/api/auth/password/reset/verify", {
			codeId,
			code: browser.code(email),
			password: "a brand new password",
		});
		expect(done.status).toBe(200);
		expect((await browser.json("GET", "/api/me")).email).toBe(email);
		expect((await old.json("GET", "/api/me")).user).toBeNull();
		expect(api.fixtures.mailbox(email).at(-1)?.subject).toBe("Your Openware password was changed");
		expect((await new Browser(api).signInWithPassword(email, PASSWORD)).status).toBe(400);
		const again = await new Browser(api).signInWithPassword(email, "a brand new password");
		expect(again.status).toBe(200);
	});

	it("answers the same for an address without an account, and no code works", async () => {
		const browser = new Browser(api);
		const email = address();
		const started = await browser.request("POST", "/api/auth/password/reset", { email });
		expect(started.status).toBe(200);
		const { codeId } = await started.json();
		expect(api.fixtures.mailbox(email).at(-1)?.text).toContain("no account uses it");
		const guess = await browser.json("POST", "/api/auth/password/reset/verify", {
			codeId,
			code: "123456",
			password: "a brand new password",
		});
		expect(guess.error.code).toBe("VERIFICATION_FAILED");
	});
});

describe("an account's password and address", () => {
	it("changes the password only with the current one, and keeps this session", async () => {
		const email = address();
		const browser = new Browser(api);
		await browser.signUpWithEmail(email, PASSWORD);
		const other = new Browser(api);
		await other.signInWithPassword(email, PASSWORD);
		const change = (body: unknown) => browser.request("PUT", "/api/account/password", body);
		expect((await change({ password: "a brand new password" })).status).toBe(400);
		expect((await change({ current: "wrong one", password: "a brand new password" })).status).toBe(
			400,
		);
		expect((await change({ current: PASSWORD, password: "a brand new password" })).status).toBe(
			204,
		);
		expect((await browser.json("GET", "/api/me")).email).toBe(email);
		expect((await other.json("GET", "/api/me")).user).toBeNull();
		expect((await other.signInWithPassword(email, "a brand new password")).status).toBe(200);
	});

	it("gives a passkey account an address, then a password", async () => {
		const browser = new Browser(api);
		await browser.signUp("Hedy");
		const refused = await browser.request("PUT", "/api/account/password", { password: PASSWORD });
		expect(refused.status).toBe(409);
		const email = address("hedy");
		const { codeId } = await browser.json("POST", "/api/account/email", { email });
		const stranger = new Browser(api);
		await stranger.signUp("Mallory");
		const stolen = await stranger.request("POST", "/api/account/email/verify", {
			codeId,
			code: browser.code(email),
		});
		expect(stolen.status).toBe(400);
		const next = await browser.json("POST", "/api/account/email", { email });
		const verified = await browser.request("POST", "/api/account/email/verify", {
			codeId: next.codeId,
			code: browser.code(email),
		});
		expect(verified.status).toBe(204);
		expect(
			(await browser.request("PUT", "/api/account/password", { password: PASSWORD })).status,
		).toBe(204);
		expect(await browser.json("GET", "/api/me")).toMatchObject({ email, hasPassword: true });
		expect((await new Browser(api).signInWithPassword(email, PASSWORD)).status).toBe(200);
	});

	it("changes the address with the password, and tells the old address", async () => {
		const email = address();
		const browser = new Browser(api);
		await browser.signUpWithEmail(email, PASSWORD);
		const next = address("new");
		const start = (body: unknown) => browser.request("POST", "/api/account/email", body);
		expect((await start({ email: next })).status).toBe(400);
		expect((await start({ email: next, password: "wrong one" })).status).toBe(400);
		expect((await start({ email, password: PASSWORD })).status).toBe(400);
		const { codeId } = await (await start({ email: next, password: PASSWORD })).json();
		const done = await browser.request("POST", "/api/account/email/verify", {
			codeId,
			code: browser.code(next),
		});
		expect(done.status).toBe(204);
		expect(api.fixtures.mailbox(email).at(-1)?.text).toContain(next);
		expect((await new Browser(api).signInWithPassword(email, PASSWORD)).status).toBe(400);
		expect((await new Browser(api).signInWithPassword(next, PASSWORD)).status).toBe(200);
	});

	it("does not move an address that another account holds", async () => {
		const taken = address();
		await new Browser(api).signUpWithEmail(taken, PASSWORD);
		const browser = new Browser(api);
		await browser.signUp("Ivy");
		const { codeId } = await browser.json("POST", "/api/account/email", { email: taken });
		expect(api.fixtures.mailbox(taken).at(-1)?.subject).toBe(
			"You already have an Openware account",
		);
		const guess = await browser.request("POST", "/api/account/email/verify", {
			codeId,
			code: "123456",
		});
		expect(guess.status).toBe(400);
		expect((await browser.json("GET", "/api/me")).email).toBeNull();
	});
});

describe("signing in with Google", () => {
	it("creates an account for a new Google user and signs the same user in again", async () => {
		const email = address("Katherine");
		const browser = new Browser(api);
		const landed = await browser.google(email, { name: "Katherine J", mode: "popup" });
		expect(`${landed.origin}${landed.pathname}`).toBe(`${ORIGIN}/auth/complete`);
		expect(Object.fromEntries(landed.searchParams)).toEqual({
			mode: "popup",
			intent: "sign-in",
			return: "/files?tab=cloud",
		});
		const me = await browser.json("GET", "/api/me");
		expect(me).toMatchObject({
			user: { displayName: "Katherine J" },
			email: email.toLowerCase(),
			hasPassword: false,
			google: email.toLowerCase(),
		});
		const again = new Browser(api);
		await again.google(email);
		expect((await again.json("GET", "/api/me")).user.id).toBe(me.user.id);
	});

	it("sends the browser to Google with a state, a nonce and a PKCE challenge", async () => {
		const browser = new Browser(api, STAGING);
		const started = await browser.request("GET", "/api/auth/google/start?return=//evil.example");
		expect(started.status).toBe(302);
		expect(started.headers.get("Set-Cookie")).toMatch(
			/^openware_google=[\w-]+; Path=\/api\/auth\/google; HttpOnly; SameSite=Lax; Max-Age=600$/,
		);
		const consent = new URL(started.headers.get("Location") ?? "");
		expect(Object.fromEntries(consent.searchParams)).toMatchObject({
			client_id: "openware-test-client",
			redirect_uri: `${STAGING}/api/auth/google/callback`,
			response_type: "code",
			scope: "openid email profile",
			code_challenge_method: "S256",
		});
		for (const name of ["state", "nonce", "code_challenge"])
			expect(consent.searchParams.get(name)).toMatch(/^[\w-]{32,}$/);
	});

	it("joins the account that already holds the verified address", async () => {
		const email = address();
		const first = new Browser(api);
		await first.signUpWithEmail(email, PASSWORD, "Lise");
		const id = (await first.json("GET", "/api/me")).user.id;
		const browser = new Browser(api);
		await browser.google(email, { name: "Someone Else" });
		expect(await browser.json("GET", "/api/me")).toMatchObject({
			user: { id, displayName: "Lise" },
			hasPassword: true,
			google: email,
		});
	});

	it("signs nobody in when the user cancels, the state differs or the address is unverified", async () => {
		const browser = new Browser(api);
		expect((await browser.google(null)).searchParams.get("error")).toBe("cancelled");
		const unverified = await browser.google(address("unverified"));
		expect(unverified.searchParams.get("error")).toBe("unverified");

		const victim = new Browser(api);
		await victim.request("GET", "/api/auth/google/start");
		const attacker = new Browser(api);
		const started = await attacker.request("GET", "/api/auth/google/start");
		const consent = new URL(started.headers.get("Location") ?? "");
		consent.pathname = "/google/approve";
		consent.searchParams.set("email", address());
		const approved = await api.fixtures.handle(new Request(consent));
		const back = new URL(approved.headers.get("Location") ?? "");
		const planted = await victim.request("GET", `${back.pathname}${back.search}`);
		expect(new URL(planted.headers.get("Location") ?? "").searchParams.get("error")).toBe(
			"expired",
		);
		for (const each of [browser, victim]) expect(each.cookie).toBe("");
	});

	it("refuses a token that is forged or meant for another sign-in", async () => {
		const { googleProfile } = await import("../src/google.ts");
		const settings = api.context.google;
		if (settings === undefined) throw new Error("Google is not set up");
		const now = Math.floor(Date.now() / 1000);
		const claims = {
			iss: settings.endpoints.issuer,
			aud: settings.clientId,
			sub: "g-1",
			email: "a@example.com",
			email_verified: true,
			nonce: "the-nonce",
			exp: now + 60,
		};
		const flow = { state: "s", nonce: "the-nonce", verifier: "v" };
		const fetched = globalThis.fetch;
		const withToken = async (token: string) => {
			globalThis.fetch = async (input, init) =>
				String(input) === settings.endpoints.token
					? new Response(JSON.stringify({ id_token: token }))
					: fetched(input, init);
			try {
				return await googleProfile(settings, flow, "code", `${ORIGIN}/api/auth/google/callback`);
			} finally {
				globalThis.fetch = fetched;
			}
		};
		const good = await api.fixtures.sign(claims);
		expect(await withToken(good)).toEqual({ subject: "g-1", email: "a@example.com", name: null });
		const [head, , signature] = good.split(".");
		const body = btoa(JSON.stringify({ ...claims, sub: "g-2" })).replace(/=+$/, "");
		await expect(withToken(`${head}.${body}.${signature}`)).rejects.toThrow("signature");
		await expect(withToken(await api.fixtures.sign({ ...claims, aud: "other" }))).rejects.toThrow(
			"another client",
		);
		await expect(withToken(await api.fixtures.sign({ ...claims, nonce: "n" }))).rejects.toThrow(
			"another sign-in",
		);
		await expect(withToken(await api.fixtures.sign({ ...claims, exp: now - 5 }))).rejects.toThrow(
			"expired",
		);
		await expect(
			withToken(await api.fixtures.sign({ ...claims, iss: "https://evil.example" })),
		).rejects.toThrow("issuer");
	});

	it("connects Google to the signed-in account and disconnects it while another way remains", async () => {
		const browser = new Browser(api);
		await browser.signUp("Mae");
		const email = address("mae");
		const landed = await browser.google(email, { intent: "connect" });
		expect(landed.searchParams.get("error")).toBeNull();
		expect(landed.searchParams.get("intent")).toBe("connect");
		expect(await browser.json("GET", "/api/me")).toMatchObject({ email: null, google: email });

		const second = await browser.google(address(), { intent: "connect" });
		expect(second.searchParams.get("error")).toBe("other");
		const stranger = new Browser(api);
		await stranger.signUp("Nina");
		expect((await stranger.google(email, { intent: "connect" })).searchParams.get("error")).toBe(
			"taken",
		);
		const nobody = await new Browser(api).google(address(), { intent: "connect" });
		expect(nobody.searchParams.get("error")).toBe("signed-out");

		const viaGoogle = new Browser(api);
		await viaGoogle.google(email);
		expect((await viaGoogle.json("GET", "/api/me")).user.displayName).toBe("Mae");
		expect((await browser.request("DELETE", "/api/account/google")).status).toBe(204);
		expect((await browser.request("DELETE", "/api/account/google")).status).toBe(404);
		expect((await browser.json("GET", "/api/me")).google).toBeNull();
	});

	it("keeps the last way to sign in: Google alone cannot be disconnected", async () => {
		const browser = new Browser(api);
		await browser.google(address());
		const refused = await browser.request("DELETE", "/api/account/google");
		expect(refused.status).toBe(409);
		expect(
			(await browser.request("PUT", "/api/account/password", { password: PASSWORD })).status,
		).toBe(204);
		expect((await browser.request("DELETE", "/api/account/google")).status).toBe(204);
	});

	it("lets the last passkey go once a password or Google can sign in", async () => {
		const browser = new Browser(api);
		await browser.signUp("Olga");
		const [passkey] = await browser.json("GET", "/api/passkeys");
		const remove = () =>
			browser.request("DELETE", `/api/passkeys/${encodeURIComponent(passkey.id)}`);
		expect((await remove()).status).toBe(409);
		await browser.google(address(), { intent: "connect" });
		expect((await remove()).status).toBe(204);
		expect((await browser.json("GET", "/api/me")).user.displayName).toBe("Olga");
	});
});
