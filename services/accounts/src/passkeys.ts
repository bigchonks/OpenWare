import {
	type AuthenticationResponseJSON,
	generateAuthenticationOptions,
	generateRegistrationOptions,
	type RegistrationResponseJSON,
	verifyAuthenticationResponse,
	verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { AccountsConfig } from "./config.ts";
import { HttpError } from "./http.ts";
import type { NewPasskey, Passkey } from "./store.ts";

const uuidBytes = (id: string) =>
	Uint8Array.from(id.replaceAll("-", "").match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

const failed = (reason: string) => new HttpError(400, "VERIFICATION_FAILED", reason);

/** The library's reason goes to the log; the user gets a sentence they can act on. */
function refused(error: unknown): HttpError {
	console.warn("Passkey refused:", error instanceof Error ? error.message : error);
	return failed("The passkey was not accepted. Try again");
}

export function registrationOptions(
	config: AccountsConfig,
	user: { id: string; displayName: string },
	exclude: Passkey[] = [],
) {
	return generateRegistrationOptions({
		rpName: config.rpName,
		rpID: config.rpId,
		userID: uuidBytes(user.id),
		userName: user.displayName,
		userDisplayName: user.displayName,
		attestationType: "none",
		excludeCredentials: exclude.map((key) => ({ id: key.id, transports: key.transports })),
		authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
	});
}

export async function verifyRegistration(
	config: AccountsConfig,
	origin: string,
	challenge: string,
	response: unknown,
): Promise<NewPasskey> {
	let result: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
	try {
		result = await verifyRegistrationResponse({
			response: response as RegistrationResponseJSON,
			expectedChallenge: challenge,
			expectedOrigin: origin,
			expectedRPID: config.rpId,
			requireUserVerification: false,
		});
	} catch (error) {
		throw refused(error);
	}
	if (!result.verified) throw refused("not verified");
	const { credential } = result.registrationInfo;
	return {
		id: credential.id,
		publicKey: credential.publicKey,
		counter: credential.counter,
		transports: credential.transports ?? [],
	};
}

export function authenticationOptions(config: AccountsConfig) {
	return generateAuthenticationOptions({ rpID: config.rpId, userVerification: "preferred" });
}

/** The credential id an authentication response claims, before it is verified. */
export function claimedCredential(response: unknown): string {
	const id = (response as { id?: unknown } | null)?.id;
	if (typeof id !== "string" || id.length === 0 || id.length > 1024 || id.includes("\u0000"))
		throw failed("The response names no passkey");
	return id;
}

export async function verifyAuthentication(
	config: AccountsConfig,
	attempt: { origin: string; challenge: string; response: unknown; passkey: Passkey },
): Promise<number> {
	const { origin, challenge, response, passkey } = attempt;
	let result: Awaited<ReturnType<typeof verifyAuthenticationResponse>>;
	try {
		result = await verifyAuthenticationResponse({
			response: response as AuthenticationResponseJSON,
			expectedChallenge: challenge,
			expectedOrigin: origin,
			expectedRPID: config.rpId,
			credential: {
				id: passkey.id,
				publicKey: new Uint8Array(passkey.publicKey),
				counter: passkey.counter,
				transports: passkey.transports as AuthenticatorTransport[],
			},
			requireUserVerification: false,
		});
	} catch (error) {
		throw refused(error);
	}
	if (!result.verified) throw refused("not verified");
	return result.authenticationInfo.newCounter;
}
