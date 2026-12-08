/**
 * The API key / token a form owner gives for "Fetch options from a URL".
 *
 * It is encrypted with the same AES-GCM helper as AI provider keys and saved
 * on the field, so the browser only ever sees a hint (last 4 characters). The
 * sealed value also records the form and the URL's origin: if the URL is
 * changed to another site, or the field is copied to another form, the key is
 * refused and must be typed again. That stops anyone with edit access from
 * sending a saved key to a server of their choosing.
 */
import {
	isAllowedAuthHeader,
	type OptionSourceAuth,
	type OptionSourceAuthType,
	OptionSourceError,
} from "@StryveForms/forms/option-source";

import { decryptApiKey, encryptApiKey } from "./ai/crypto";

const PURPOSE = "option-source-auth.v1";
const HINT_LENGTH = 4;
const MIN_HINTED_LENGTH = 12;

interface Sealed {
	formId: string;
	origin: string;
	purpose: string;
	secret: string;
}

/** The auth settings the editor sends: a new secret, or the saved one. */
export interface OptionSourceAuthInput {
	header_name?: string;
	secret?: string;
	secret_encrypted?: string;
	type: "none" | OptionSourceAuthType;
	username?: string;
}

function seal(signingSecret: string, sealed: Omit<Sealed, "purpose">): string {
	return encryptApiKey(
		signingSecret,
		JSON.stringify({ ...sealed, purpose: PURPOSE })
	);
}

function open(
	signingSecret: string,
	encrypted: string,
	expected: { formId: string; origin: string }
): string {
	let sealed: Partial<Sealed>;
	try {
		sealed = JSON.parse(decryptApiKey(signingSecret, encrypted)) as Sealed;
	} catch (error) {
		throw new OptionSourceError(
			"The saved key can't be read any more. Enter it again.",
			{ cause: error }
		);
	}
	if (
		sealed.purpose !== PURPOSE ||
		sealed.formId !== expected.formId ||
		sealed.origin !== expected.origin ||
		typeof sealed.secret !== "string"
	) {
		throw new OptionSourceError(
			"The saved key was set up for a different address or form. Enter it again."
		);
	}
	return sealed.secret;
}

function hintFor(secret: string): string | undefined {
	return secret.length >= MIN_HINTED_LENGTH
		? secret.slice(-HINT_LENGTH)
		: undefined;
}

/** Request headers that sign in with `secret`. */
function headersFor(
	auth: OptionSourceAuthInput,
	secret: string
): Record<string, string> {
	if (auth.type === "bearer") {
		return { authorization: `Bearer ${secret}` };
	}
	if (auth.type === "basic") {
		const pair = `${auth.username ?? ""}:${secret}`;
		return {
			authorization: `Basic ${Buffer.from(pair, "utf8").toString("base64")}`,
		};
	}
	const name = auth.header_name?.trim() ?? "";
	if (!isAllowedAuthHeader(name)) {
		throw new OptionSourceError(
			"Use a header name made of letters, numbers and dashes, like X-API-Key."
		);
	}
	return { [name.toLowerCase()]: secret };
}

const HEADER_VALUE_BREAK = /[\r\n]/;

/**
 * Works out the headers for this request and the auth to save on the field.
 * Returns `{ headers: {}, saved: null }` when the URL needs no sign-in.
 */
export function resolveOptionSourceAuth(
	signingSecret: string,
	auth: OptionSourceAuthInput | undefined,
	context: { formId: string; url: URL }
): { headers: Record<string, string>; saved: OptionSourceAuth | null } {
	if (!auth || auth.type === "none") {
		return { headers: {}, saved: null };
	}
	const { origin } = context.url;
	const typed = auth.secret?.trim();
	let secret: string;
	if (typed) {
		secret = typed;
	} else if (auth.secret_encrypted) {
		secret = open(signingSecret, auth.secret_encrypted, {
			formId: context.formId,
			origin,
		});
	} else {
		throw new OptionSourceError("Enter the key or token to sign in with.");
	}
	if (
		HEADER_VALUE_BREAK.test(secret) ||
		HEADER_VALUE_BREAK.test(auth.username ?? "")
	) {
		throw new OptionSourceError("The key can't contain line breaks.");
	}
	const headers = headersFor(auth, secret);
	const saved: OptionSourceAuth = {
		secret_encrypted: typed
			? seal(signingSecret, { formId: context.formId, origin, secret })
			: (auth.secret_encrypted ?? ""),
		type: auth.type,
	};
	const hint = hintFor(secret);
	if (hint) {
		saved.hint = hint;
	}
	if (auth.type === "header") {
		saved.header_name = auth.header_name?.trim();
	}
	if (auth.type === "basic") {
		saved.username = auth.username ?? "";
	}
	return { headers, saved };
}
