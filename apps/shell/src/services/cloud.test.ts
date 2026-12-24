import { OpenwareError } from "@openware/tool-sdk";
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
	it("posts a file as bytes from a desktop window, whose web engine cannot post a Blob", async () => {
		vi.stubGlobal(
			"openwareWindow",
			Object.freeze({ app: "viewer", version: "1.0.0", token: "t0" }),
		);
		const calls = stubFetch(answer(201, { id: "f2" }));
		const data = new Blob(["abc"], { type: "text/plain" });
		expect(await saveCloudFile({ name: "b.txt", data, type: "text/plain" })).toEqual({ id: "f2" });
		const sent = calls[0]?.init;
		expect(sent?.body).toBeInstanceOf(ArrayBuffer);
		expect(new TextDecoder().decode(sent?.body as ArrayBuffer)).toBe("abc");
		const headers = new Headers(sent?.headers);
		expect([headers.get("X-Openware-Window"), headers.get("Content-Type")]).toEqual([
			"t0",
			"text/plain",
		]);
	});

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
		expect(signedOut).toBeInstanceOf(OpenwareError);
		expect(signedOut).toMatchObject({
			code: "UNAVAILABLE",
			message: "Sign in to use cloud storage",
		});
		await expect(saveCloudFile({ name: "x", data: new Uint8Array() })).rejects.toMatchObject({
			code: "QUOTA_EXCEEDED",
		});
		await expect(openCloudFile("gone")).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("says in a desktop window that cloud files need a connection, and sends its token", async () => {
		const down = () => answer(503, { error: { code: "UNAVAILABLE", message: "No connection" } });
		// In a browser the words stay as they were.
		stubFetch(down());
		await expect(listCloudFiles()).rejects.toMatchObject({
			code: "UNAVAILABLE",
			message: "Cloud storage is not available",
		});

		vi.stubGlobal("openwareWindow", Object.freeze({ app: "viewer", token: "c0ffee" }));
		const calls = stubFetch(down(), down(), answer(401, { error: { code: "SIGNED_OUT" } }));
		const needs = {
			code: "UNAVAILABLE",
			message: "Cloud files need a connection. Check your connection and try again.",
		};
		await expect(listCloudFiles()).rejects.toMatchObject(needs);
		await expect(saveCloudFile({ name: "a.pdf", data: new ArrayBuffer(1) })).rejects.toMatchObject(
			needs,
		);
		await expect(openCloudFile("f1")).rejects.toMatchObject({
			code: "UNAVAILABLE",
			message: "Sign in to use cloud storage",
		});
		// A request that reached nothing at all reads the same.
		await expect(deleteCloudFile("f1")).rejects.toMatchObject(needs);
		for (const call of calls)
			expect(new Headers(call.init.headers).get("X-Openware-Window")).toBe("c0ffee");
		const saved = new Headers(calls[1]?.init.headers);
		expect(saved.get("X-File-Name")).toBe("a.pdf");
		expect(saved.get("Content-Type")).toBe("application/octet-stream");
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
				email: "ada@example.com",
			}),
			answer(200, { user: null }),
			answer(404, { error: { code: "UNAVAILABLE", message: "no accounts" } }),
		);
		await account.refresh();
		expect(account.state()).toMatchObject({ status: "signed-in", email: "ada@example.com" });
		await account.refresh();
		expect(account.state().status).toBe("signed-out");
		await account.refresh();
		expect(account.state().status).toBe("unavailable");
		await account.refresh();
		expect(account.state().status).toBe("unavailable");
	});
});
