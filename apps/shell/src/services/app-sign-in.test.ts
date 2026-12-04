import { afterEach, describe, expect, it, vi } from "vitest";
import { appAddress, appSignIn, parseAppSignIn, signInTarget } from "./app-sign-in.ts";

vi.mock("../releases.ts", () => ({
	releases: {
		tools: () => [{ id: "pdf-toolkit", name: "PDF Toolkit" }],
	},
}));

afterEach(() => {
	vi.unstubAllGlobals();
});

const CHALLENGE = "ab".repeat(32);
const STATE = "0123456789abcdef".repeat(2);
const query = (changes: Record<string, string | null> = {}) => {
	const params = new URLSearchParams({
		challenge: CHALLENGE,
		port: "49152",
		state: STATE,
		device: "Ada's PC",
	});
	for (const [name, value] of Object.entries(changes)) {
		if (value === null) params.delete(name);
		else params.set(name, value);
	}
	return `?${params}`;
};

describe("parseAppSignIn", () => {
	it("reads the request the Openware app sends", () => {
		expect(parseAppSignIn(query())).toEqual({
			challenge: CHALLENGE,
			port: 49152,
			state: STATE,
			device: "Ada's PC",
		});
		expect(parseAppSignIn(query({ port: "1024", device: "  Desk  " }))).toMatchObject({
			port: 1024,
			device: "Desk",
		});
		expect(parseAppSignIn(query({ port: "65535", device: "x".repeat(64) }))).not.toBeNull();
	});

	it("reads the app whose desktop window asks", () => {
		expect(parseAppSignIn(query({ app: "pdf-toolkit" }))).toEqual({
			challenge: CHALLENGE,
			port: 49152,
			state: STATE,
			device: "Ada's PC",
			app: "pdf-toolkit",
		});
	});

	it.each([
		["no challenge", { challenge: null }],
		["a short challenge", { challenge: "ab".repeat(31) }],
		["a challenge in capitals", { challenge: "AB".repeat(32) }],
		["a challenge that is not hex", { challenge: "zz".repeat(32) }],
		["no state", { state: null }],
		["a long state", { state: `${STATE}0` }],
		["no port", { port: null }],
		["a port below 1024", { port: "1023" }],
		["a port above 65535", { port: "65536" }],
		["a port with a sign", { port: "+8080" }],
		["a port with a fraction", { port: "8080.5" }],
		["a port that names a host", { port: "8080@example.com" }],
		["no device", { device: null }],
		["an empty device", { device: "   " }],
		["a long device", { device: "x".repeat(65) }],
		["a device with a line break", { device: "Desk\nevil" }],
		["an empty app", { app: "" }],
		["an app in capitals", { app: "PDF" }],
		["an app with a path", { app: "../account" }],
		["an app with a long id", { app: "a".repeat(41) }],
	])("refuses %s", (_what, changes) => {
		expect(parseAppSignIn(query(changes))).toBeNull();
	});
});

describe("appAddress", () => {
	const request = { challenge: CHALLENGE, port: 49152, state: STATE, device: "Desk" };

	it("hands the code to the app's listener on this computer", () => {
		expect(appAddress(request, { code: "a b&c=d" })).toBe(
			`http://127.0.0.1:49152/?code=a+b%26c%3Dd&state=${STATE}`,
		);
	});

	it("tells the listener that the user cancelled", () => {
		expect(appAddress(request, { error: "cancelled" })).toBe(
			`http://127.0.0.1:49152/?error=cancelled&state=${STATE}`,
		);
	});
});

describe("signInTarget", () => {
	it("is the Openware app when the request names no app", () => {
		for (const none of [undefined, null, "", "Not An Id"])
			expect(signInTarget(none)).toEqual({
				atStart: "The Openware app",
				inText: "the Openware app",
			});
	});

	it("is the app by its name in the current release", () => {
		expect(signInTarget("pdf-toolkit")).toEqual({ atStart: "PDF Toolkit", inText: "PDF Toolkit" });
	});

	it("is a desktop app without a name when the release has no such app", () => {
		expect(signInTarget("gone")).toEqual({
			atStart: "An Openware desktop app",
			inText: "an Openware desktop app",
		});
	});
});

describe("approving", () => {
	const request = { challenge: CHALLENGE, port: 49152, state: STATE, device: "Desk" };
	const sent = async (asked: Parameters<typeof appSignIn.approve>[0]) => {
		const fetched = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ code: "c" }));
		vi.stubGlobal("fetch", fetched);
		expect(await appSignIn.approve(asked)).toBe("c");
		return JSON.parse(String(fetched.mock.calls[0]?.[1].body));
	};

	it("names no app for the Openware app", async () => {
		expect(await sent(request)).toEqual({ challenge: CHALLENGE, device: "Desk" });
	});

	it("names the app for its desktop window, so the code works only for a window", async () => {
		expect(await sent({ ...request, app: "pdf-toolkit" })).toEqual({
			challenge: CHALLENGE,
			device: "Desk",
			app: "pdf-toolkit",
		});
	});
});
