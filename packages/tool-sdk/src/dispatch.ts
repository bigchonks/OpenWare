import { OpenwareError } from "./errors.ts";
import {
	type Capability,
	isMethod,
	METHOD_CAPABILITY,
	type Method,
	type Params,
	type Result,
	type WireError,
} from "./protocol.ts";
import { validateParams } from "./validate.ts";

export type Handler<M extends Method> = (params: Params<M>) => Result<M> | Promise<Result<M>>;
export type Handlers = { [M in Method]: Handler<M> };

export interface DispatcherOptions {
	capabilities: readonly Capability[];
	/** Event names allowed for telemetry.event, or "any" to skip the allowlist. */
	telemetryEvents: readonly string[] | "any";
	handlers: Handlers;
}

export type DispatchOutcome = { ok: true; result: unknown } | { ok: false; error: WireError };

export type Dispatcher = (method: string, params: unknown) => Promise<DispatchOutcome>;

/** Checks capability, parameters and the telemetry allowlist, then runs the handler. */
export function createDispatcher(options: DispatcherOptions): Dispatcher {
	const granted = new Set(options.capabilities);
	const events = options.telemetryEvents === "any" ? null : new Set(options.telemetryEvents);

	function reject(method: string, params: unknown): OpenwareError | null {
		if (!isMethod(method))
			return new OpenwareError("INVALID_REQUEST", `Unknown method "${method}"`);
		const capability = METHOD_CAPABILITY[method];
		if (!granted.has(capability)) {
			return new OpenwareError("CAPABILITY_DENIED", `${capability} is not declared in tool.yaml`);
		}
		const problem = validateParams(method, params);
		if (problem !== null) return new OpenwareError("INVALID_REQUEST", `${method}: ${problem}`);
		const name = (params as { name?: unknown } | null)?.name;
		if (method === "telemetry.event" && events !== null && !events.has(name as string)) {
			return new OpenwareError(
				"INVALID_REQUEST",
				`Event "${String(name)}" is not in telemetry_events`,
			);
		}
		return null;
	}

	return async (method, params) => {
		const refusal = reject(method, params);
		if (refusal !== null) return { ok: false, error: refusal.toWire() };
		try {
			const handler = options.handlers[method as Method] as (params: unknown) => unknown;
			return { ok: true, result: await handler(params ?? null) };
		} catch (error) {
			const wire =
				error instanceof OpenwareError
					? error.toWire()
					: { code: "INTERNAL" as const, message: "Request failed" };
			return { ok: false, error: wire };
		}
	};
}
