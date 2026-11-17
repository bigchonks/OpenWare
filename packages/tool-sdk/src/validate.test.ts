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

	it("holds telemetry props to the limits of the service that stores them", () => {
		const event = (props: Record<string, unknown>) =>
			validateParams("telemetry.event", { name: "export_done", props });
		expect(event({ ["k".repeat(60)]: 1.5, ok: true, format: "wav" })).toBeNull();
		expect(event({ ["k".repeat(61)]: 1 })).toMatch(/keys/);
		expect(event({ ratio: Number.NaN })).toMatch(/finite/);
		expect(event({ ratio: Number.POSITIVE_INFINITY })).toMatch(/finite/);
		expect(event({ note: "x".repeat(201) })).not.toBeNull();
	});

	it("limits render options size", () => {
		const options = { blob: "x".repeat(20_000) };
		expect(validateParams("render.submit", { kind: "v", input: new Blob(), options })).toMatch(
			/bytes/,
		);
	});

	it("takes only JSON values in render options, so the size limit cannot be bypassed", () => {
		const submit = (options: unknown) =>
			validateParams("render.submit", { kind: "v", input: new Blob(), options });
		expect(
			submit({ fps: 30, title: "t", loop: false, crop: null, sizes: [1, { w: 2 }] }),
		).toBeNull();

		const cycle: Record<string, unknown> = {};
		cycle.self = cycle;
		for (const value of [
			new ArrayBuffer(1024 * 1024),
			new Uint8Array(8),
			new Blob(["x"]),
			new Map([["a", 1]]),
			new Date(0),
			Number.NaN,
			undefined,
			cycle,
		]) {
			expect(submit({ value })).toMatch(/JSON/);
			expect(submit({ nested: [{ value }] })).toMatch(/JSON/);
		}
	});
});
