/**
 * A form's submit key: a secret a website's own server sends as
 * `Authorization: Bearer sfk_…` when it passes a visitor's answers on.
 *
 * Holding it proves the request comes from the owner's server, not from a
 * visitor's browser, so that server is trusted to say who the visitor is
 * (their IP address and browser) and has already done its own spam checks.
 * Only a hash is stored; the key is shown once, when it is created.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const SUBMIT_KEY_PREFIX = "sfk_";
const KEY_BYTES = 32;
const HINT_LENGTH = 4;

export function hashSubmitKey(key: string): string {
	return createHash("sha256").update(key).digest("hex");
}

export function generateSubmitKey(): {
	hash: string;
	hint: string;
	key: string;
} {
	const key = `${SUBMIT_KEY_PREFIX}${randomBytes(KEY_BYTES).toString("base64url")}`;
	return { hash: hashSubmitKey(key), hint: key.slice(-HINT_LENGTH), key };
}

/** True when `key` is this form's submit key. */
export function submitKeyMatches(
	row: { submitKeyHash: string | null },
	key: string | null | undefined
): boolean {
	if (!(row.submitKeyHash && key?.startsWith(SUBMIT_KEY_PREFIX))) {
		return false;
	}
	const expected = Buffer.from(row.submitKeyHash, "hex");
	const actual = Buffer.from(hashSubmitKey(key), "hex");
	return expected.length === actual.length && timingSafeEqual(expected, actual);
}
