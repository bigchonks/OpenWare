import { describe, expect, it } from "vitest";
import { createDispatcher, type Handlers } from "./dispatch.ts";
import { OpenwareError } from "./errors.ts";

const handlers = {
	"ui.toast": () => null,
	"user.current": () => {
		throw new Error("secret detail");
	},
	"cloud.open": () => {
		throw new OpenwareError("NOT_FOUND", "missing");
	},
	"telemetry.event": () => null,
} as unknown as Handlers;

const dispatch = createDispatcher({
	capabilities: ["ui.toast", "user.current", "cloud.open", "telemetry.event"],
	telemetryEvents: ["opened"],
	handlers,
});

describe("createDispatcher", () => {
	it("runs a declared method", async () => {
		expect(await dispatch("ui.toast", { message: "hi" })).toEqual({ ok: true, result: null });
	});

	it("denies undeclared capabilities", async () => {
		const outcome = await dispatch("files.open", {});
		expect(outcome).toMatchObject({ ok: false, error: { code: "CAPABILITY_DENIED" } });
	});

	it("rejects unknown methods", async () => {
		const outcome = await dispatch("constructor", {});
		expect(outcome).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
	});

	it("rejects invalid parameters before calling the handler", async () => {
		const outcome = await dispatch("ui.toast", { message: 5 });
		expect(outcome).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
	});

	it("enforces the telemetry allowlist", async () => {
		expect(await dispatch("telemetry.event", { name: "opened" })).toMatchObject({ ok: true });
		expect(await dispatch("telemetry.event", { name: "other" })).toMatchObject({
			ok: false,
			error: { code: "INVALID_REQUEST" },
		});
	});

	it("passes OpenwareError codes through", async () => {
		expect(await dispatch("cloud.open", {})).toMatchObject({
			ok: false,
			error: { code: "NOT_FOUND" },
		});
	});

	it("hides internal error details", async () => {
		expect(await dispatch("user.current", null)).toEqual({
			ok: false,
			error: { code: "INTERNAL", message: "Request failed" },
		});
	});
});
