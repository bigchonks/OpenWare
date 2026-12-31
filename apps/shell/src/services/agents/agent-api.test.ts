import { expect, it } from "vitest";
import { answerAddress, parseConnect } from "./agent-api.ts";

const asked = (changes: Record<string, string> = {}) =>
	`?${new URLSearchParams({
		...{ response_type: "code", client_id: "app.x", code_challenge: "c", state: "s 1" },
		...{ redirect_uri: "http://localhost:5000/callback?a=1", code_challenge_method: "S256" },
		...changes,
	})}`;

it("reads what an AI app asks, and answers at its address", () => {
	const request = parseConnect(asked());
	if (request === null) throw new Error("It is a request");
	const answer = new URL(answerAddress(request, { code: "42" }));
	expect(answer.origin + answer.pathname).toBe("http://localhost:5000/callback");
	expect(Object.fromEntries(answer.searchParams)).toEqual({
		...{ a: "1", code: "42", state: "s 1" },
		iss: location.origin,
	});
	const refused = new URL(answerAddress(request, { error: "access_denied" }));
	expect(refused.searchParams.get("error")).toBe("access_denied");
});

it("takes no request without a proof", () => {
	for (const wrong of [
		{ code_challenge_method: "plain" },
		{ code_challenge: "" },
		{ response_type: "token" },
		{ client_id: "" },
	])
		expect(parseConnect(asked(wrong)), JSON.stringify(wrong)).toBeNull();
});
