import { describe, expect, it } from "vitest";
import { validateParams } from "./validate.ts";

describe("validateParams", () => {
	it("accepts well-formed requests", () => {
		expect(
			validateParams("files.open", { accept: [".pdf", "image/*"], multiple: true }),
		).toBeNull();
		expect(validateParams("files.save", { name: "a.txt", data: new Uint8Array(1) })).toBeNull();
		expect(
			validateParams("storage.scratch.write", { path: "drafts/one.json", data: new Blob() }),
		).toBeNull();
		expect(validateParams("storage.scratch.list", null)).toBeNull();
		expect(
			validateParams("telemetry.event", { name: "file_opened", props: { pages: 3 } }),
		).toBeNull();
		expect(
			validateParams("render.submit", { kind: "video", input: new ArrayBuffer(1) }),
		).toBeNull();
	});

	it("rejects unknown parameters", () => {
		expect(validateParams("files.open", { accept: [".pdf"], extra: 1 })).toMatch(
			/unknown parameter/,
		);
	});

	it("rejects parameters on methods that take none", () => {
		expect(validateParams("user.current", { id: "x" })).toMatch(/no parameters/);
	});

	it.each([
		"../escape",
		"a/../b",
		".hidden",
		"a//b",
		"/absolute",
		"a\\b",
		"a/b/c/d/e/f/g/h/i",
		"x".repeat(201),
	])("rejects the scratch path %s", (path) => {
		expect(validateParams("storage.scratch.read", { path })).not.toBeNull();
	});

	it("rejects non-binary data", () => {
		expect(validateParams("files.save", { name: "a", data: "text" })).toMatch(/data must be/);
	});

	it("rejects malformed accept entries", () => {
		expect(validateParams("files.open", { accept: ["pdf"] })).toMatch(/accept/);
	});

	it("rejects telemetry props that are not flat values", () => {
		expect(
			validateParams("telemetry.event", { name: "x", props: { nested: { a: 1 } } }),
		).not.toBeNull();
		expect(validateParams("telemetry.event", { name: "Bad-Name" })).not.toBeNull();
	});

	it("limits render options size", () => {
		const options = { blob: "x".repeat(20_000) };
		expect(validateParams("render.submit", { kind: "v", input: new Blob(), options })).toMatch(
			/bytes/,
		);
	});
});
