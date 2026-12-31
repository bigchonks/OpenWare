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

	it("takes 1 to 50 well-formed files for files.send, and names the one that is not", () => {
		const file = { name: "a.wav", data: new Uint8Array(1), type: "audio/wav" };
		const send = (files: unknown) => validateParams("files.send", { files });
		expect(send([file])).toBeNull();
		expect(
			send(Array.from({ length: 50 }, () => ({ name: "a.wav", data: new Blob([]) }))),
		).toBeNull();
		expect(send([])).toBe("files must be an array of 1 to 50 files");
		expect(send(Array.from({ length: 51 }, () => file))).toMatch(/1 to 50 files/);
		expect(send(file)).toMatch(/must be an array/);
		expect(send([file, { name: "b.wav" }])).toBe(
			"files file 2 data must be an ArrayBuffer, Uint8Array or Blob",
		);
		expect(send([{ ...file, name: "" }])).toMatch(/file 1 name must be a non-empty string/);
		expect(send([{ ...file, type: "wav" }])).toBe("files file 1 type must be a MIME type");
		expect(send([{ ...file, path: "/tmp/a.wav" }])).toBe(
			'files file 1 has an unknown field "path"',
		);
		expect(send(["a.wav"])).toBe("files file 1 must be an object");
		expect(validateParams("files.send", { files: [file], app: "x" })).toMatch(/unknown parameter/);
	});

	it("takes a named file for files.print, and no type, since only a PDF prints", () => {
		const data = new Uint8Array(1);
		expect(validateParams("files.print", { name: "a.pdf", data })).toBeNull();
		expect(validateParams("files.print", { name: "", data })).toMatch(/^name must be/);
		expect(validateParams("files.print", { name: "a.pdf", data: "%PDF-" })).toMatch(/^data must/);
		expect(validateParams("files.print", { name: "a.pdf", data, type: "text/html" })).toBe(
			'unknown parameter "type"',
		);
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

	it("takes a short JSON value as a place", () => {
		const show = (params: unknown) => validateParams("session.place.show", params);
		for (const place of [null, "a", { slide: "a", objects: ["Box"] }])
			expect(show({ place })).toBeNull();
		expect(show({})).toMatch(/place must hold only JSON values/);
		expect(show({ place: "x".repeat(4_000) })).toMatch(/place must be at most 4000/);
	});

	it("takes a JSON value as a session's state, with an optional title of 1 to 120 characters", () => {
		const save = (params: unknown) => validateParams("session.state.save", params);
		expect(validateParams("session.state.load", null)).toBeNull();
		expect(validateParams("session.state.load", { id: "x" })).toMatch(/no parameters/);
		for (const state of [null, 0, "draft", false, [1, { pages: [] }], { tracks: [{ gain: -6 }] }]) {
			expect(save({ state })).toBeNull();
		}
		expect(save({ state: {}, title: "alpha.pdf" })).toBeNull();
		expect(save({ state: {}, title: ` ${"x".repeat(120)} ` })).toBeNull();

		const cycle: Record<string, unknown> = {};
		cycle.self = cycle;
		for (const state of [undefined, new Uint8Array(4), new Blob(["x"]), Number.NaN, cycle]) {
			expect(save({ state })).toMatch(/state must hold only JSON values/);
			expect(save({ state: { nested: [state] } })).toMatch(/JSON/);
		}
		expect(save({})).toMatch(/state must hold only JSON values/);
		for (const title of ["", "   ", "x".repeat(121), 7]) {
			expect(save({ state: {}, title })).toMatch(/title must be a string of 1 to 120/);
		}
		expect(save({ state: {}, name: "x" })).toMatch(/unknown parameter/);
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
