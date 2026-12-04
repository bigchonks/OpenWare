import { ERROR_CODES, type ErrorCode, type WireError } from "./protocol.ts";

export class OpenwareError extends Error {
	readonly code: ErrorCode;

	constructor(code: ErrorCode, message: string) {
		super(message);
		this.name = "OpenwareError";
		this.code = code;
	}

	toWire(): WireError {
		return { code: this.code, message: this.message };
	}

	static fromWire(error: unknown): OpenwareError {
		if (typeof error === "object" && error !== null) {
			const { code, message } = error as Record<string, unknown>;
			if ((ERROR_CODES as readonly unknown[]).includes(code) && typeof message === "string") {
				return new OpenwareError(code as ErrorCode, message);
			}
		}
		return new OpenwareError("INTERNAL", "Malformed error from the shell");
	}
}

export function isOpenwareError(value: unknown): value is OpenwareError {
	return value instanceof OpenwareError;
}
