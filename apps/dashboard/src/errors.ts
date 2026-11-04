export const UNREACHABLE = 0;

export class ApiError extends Error {
	readonly status: number;

	constructor(status: number, message: string) {
		super(message);
		this.name = "ApiError";
		this.status = status;
	}
}

function validationMessages(detail: unknown[]): string[] {
	return detail.flatMap((item) => {
		const message = (item as { msg?: unknown } | null)?.msg;
		return typeof message === "string" ? [message] : [];
	});
}

export function errorDetail(status: number, body: unknown): string {
	const detail = (body as { detail?: unknown } | null)?.detail;
	if (typeof detail === "string" && detail !== "") return detail;
	if (Array.isArray(detail)) {
		const messages = validationMessages(detail);
		if (messages.length > 0) return messages.join("; ");
	}
	return `Request failed with status ${status}`;
}

export function describeFailure(error: unknown, baseUrl: string): string {
	if (!(error instanceof ApiError)) return String(error);
	if (error.status === UNREACHABLE) return `Cannot reach the coordinator at ${baseUrl}.`;
	if (error.status === 401) return "The admin token was rejected (401). Check the token.";
	return error.message;
}
