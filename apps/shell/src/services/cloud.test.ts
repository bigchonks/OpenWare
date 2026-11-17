import { SuiteError } from "@suite/tool-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { account } from "./account.ts";
import {
	deleteCloudFile,
	downloadCloudFile,
	listCloudFiles,
	openCloudFile,
	saveCloudFile,
} from "./cloud.ts";

function answer(status: number, body: unknown, headers: Record<string, string> = {}) {
	return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
}

function stubFetch(...responses: Response[]) {
	const calls: { url: string; init: RequestInit }[] = [];
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init: RequestInit) => {
			calls.push({ url, init });
			const next = responses.shift();
			if (next === undefined) throw new TypeError("network down");
			return next;
		}),
	);
	return calls;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("cloud files", () => {
	it("lists with the accept filter, opens with the stored name and type, and saves", async () => {
		const calls = stubFetch(
			answer(200, [{ id: "f1", name: "a.pdf", type: "application/pdf", size: 3, modifiedAt: 1 }]),
			answer(200, "abc", {
				"X-File-Name": encodeURIComponent("Résumé.pdf"),
				"X-File-Type": "application/pdf",
				"X-File-Modified": "5",
			}),
			answer(201, { id: "f2", name: "b.txt", type: "text/plain", size: 2, modifiedAt: 2 }),
		);
		expect(await listCloudFiles([".pdf", "application/pdf"])).toHaveLength(1);
		expect(calls[0]?.url).toBe("/api/files?accept=.pdf%2Capplication%2Fpdf");

		const opened = await openCloudFile("f1");
		expect(opened).toMatchObject({
			id: "f1",
			name: "Résumé.pdf",
			type: "application/pdf",
			size: 3,
		});
		expect(new TextDecoder().decode(opened.data)).toBe("abc");

		expect(
			await saveCloudFile({ name: "b.txt", data: new Uint8Array([1, 2]), type: "text/plain" }),
		).toEqual({ id: "f2" });
		const saveCall = calls[2];
		expect(saveCall?.init.method).toBe("POST");
		const headers = (saveCall?.init.headers ?? {}) as Record<string, string>;
		expect(headers["X-File-Name"]).toBe("b.txt");
	});

	it("fetches a file to download as a Blob, with its stored name and type", async () => {
		const calls = stubFetch(
			answer(200, "abc", {
				"X-File-Name": encodeURIComponent("Résumé.pdf"),
				"X-File-Type": "application/pdf",
			}),
			answer(404, { error: { code: "NOT_FOUND", message: "No such file" } }),
		);
		const file = await downloadCloudFile("a/b");
		expect(calls[0]).toMatchObject({ url: "/api/files/a%2Fb", init: { method: "GET" } });
		expect(file).toMatchObject({ name: "Résumé.pdf", type: "application/pdf" });
		expect(file.data).toBeInstanceOf(Blob);
		expect(await file.data.text()).toBe("abc");
		await expect(downloadCloudFile("gone")).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("tells tools to sign in, and passes quota and missing-file errors through", async () => {
		const error = (code: string, status: number) =>
			answer(status, { error: { code, message: code } });
		stubFetch(error("SIGNED_OUT", 401), error("QUOTA_EXCEEDED", 413), error("NOT_FOUND", 404));
		const signedOut = await listCloudFiles().catch((e: unknown) => e);
		expect(signedOut).toBeInstanceOf(SuiteError);
		expect(signedOut).toMatchObject({
			code: "UNAVAILABLE",
			message: "Sign in to use cloud storage",
		});
		await expect(saveCloudFile({ name: "x", data: new Uint8Array() })).rejects.toMatchObject({
			code: "QUOTA_EXCEEDED",
		});
		await expect(openCloudFile("gone")).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("deletes a file by id, and reports one that is already gone", async () => {
		const calls = stubFetch(
			new Response(null, { status: 204 }),
			answer(404, { error: { code: "NOT_FOUND", message: "No such file" } }),
		);
		await expect(deleteCloudFile("a/b")).resolves.toBeUndefined();
		expect(calls[0]).toMatchObject({ url: "/api/files/a%2Fb", init: { method: "DELETE" } });
		await expect(deleteCloudFile("gone")).rejects.toMatchObject({
			code: "NOT_FOUND",
			message: "No such file",
		});
	});
});

describe("account", () => {
	it("is signed in, signed out, or unavailable, depending on what /api/me answers", async () => {
		stubFetch(
			answer(200, {
				user: { id: "u", displayName: "Ada", plan: "free" },
				storage: { used: 1, limit: 2 },
				recoveryCodesLeft: 9,
			}),
			answer(200, { user: null }),
			answer(404, { error: { code: "UNAVAILABLE", message: "no accounts" } }),
		);
		await account.refresh();
		expect(account.state()).toMatchObject({ status: "signed-in", recoveryCodesLeft: 9 });
		await account.refresh();
		expect(account.state().status).toBe("signed-out");
		await account.refresh();
		expect(account.state().status).toBe("unavailable");
		await account.refresh();
		expect(account.state().status).toBe("unavailable");
	});
});
