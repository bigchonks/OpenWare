import { ERROR_CODES, type ErrorCode, type WireError } from "./protocol.ts";

export class SuiteError extends Error {
	readonly code: ErrorCode;

	constructor(code: ErrorCode, message: string) {
		super(message);
		this.name = "SuiteError";
		this.code = code;
	}

	toWire(): WireError {
		return { code: this.code, message: this.message };
	}

	static fromWire(error: unknown): SuiteError {
		if (typeof error === "object" && error !== null) {
			const { code, message } = error as Record<string, unknown>;
			if ((ERROR_CODES as readonly unknown[]).includes(code) && typeof message === "string") {
				return new SuiteError(code as ErrorCode, message);
			}
		}
		return new SuiteError("INTERNAL", "Malformed error from the shell");
	}
}

export function isSuiteError(value: unknown): value is SuiteError {
	return value instanceof SuiteError;
}
