import type { ToolCall } from "./messages.ts";

/** A call from the arguments as the model wrote them, which may not be the object they should be. */
export function parsedCall(id: string, name: string, text: string): ToolCall {
	if (text.trim() === "") return { id, name, args: {} };
	try {
		const args: unknown = JSON.parse(text);
		if (typeof args === "object" && args !== null && !Array.isArray(args))
			return { id, name, args: args as Record<string, unknown> };
	} catch {
		// answered below
	}
	return { id, name, args: {}, problem: "The arguments were not a JSON object" };
}
