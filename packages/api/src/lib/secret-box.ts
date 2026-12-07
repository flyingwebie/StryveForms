/**
 * Encrypts secrets that must be read back later (AES-256-GCM): an incoming
 * webhook's token, a connected import source's API key. The key is derived
 * with HKDF-SHA256 from the server's signing secret; `purpose` keeps each use
 * on its own derived key, so one can never decrypt another's values.
 */
import {
	createCipheriv,
	createDecipheriv,
	hkdfSync,
	randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const KEY_LENGTH = 32;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const MIN_SECRET_LENGTH = 16;

export type SecretPurpose = "incoming-webhook-token" | "import-source-key";

export class SecretUnreadableError extends Error {
	constructor(cause?: unknown) {
		super(
			"This secret can't be read. It was saved with a different server secret; create a new one.",
			{ cause }
		);
	}
}

function deriveKey(secret: string, purpose: SecretPurpose): Buffer {
	if (!secret || secret.length < MIN_SECRET_LENGTH) {
		throw new Error(
			"The server secret is missing or too short to derive an encryption key"
		);
	}
	return Buffer.from(
		hkdfSync("sha256", secret, "", `stryveforms.${purpose}.v1`, KEY_LENGTH)
	);
}

export function sealSecret(
	secret: string,
	purpose: SecretPurpose,
	plaintext: string
): string {
	const iv = randomBytes(IV_LENGTH);
	const cipher = createCipheriv(ALGORITHM, deriveKey(secret, purpose), iv);
	const ciphertext = Buffer.concat([
		cipher.update(plaintext, "utf8"),
		cipher.final(),
	]);
	return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString(
		"base64"
	);
}

/** Reverses {@link sealSecret}. Throws `SecretUnreadableError` on a wrong secret or tampering. */
export function openSecret(
	secret: string,
	purpose: SecretPurpose,
	sealed: string
): string {
	const raw = Buffer.from(sealed, "base64");
	if (raw.length <= IV_LENGTH + AUTH_TAG_LENGTH) {
		throw new SecretUnreadableError();
	}
	try {
		const decipher = createDecipheriv(
			ALGORITHM,
			deriveKey(secret, purpose),
			raw.subarray(0, IV_LENGTH)
		);
		decipher.setAuthTag(raw.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH));
		return Buffer.concat([
			decipher.update(raw.subarray(IV_LENGTH + AUTH_TAG_LENGTH)),
			decipher.final(),
		]).toString("utf8");
	} catch (cause) {
		// biome-ignore lint/style/useErrorCause: passed through the subclass constructor
		throw new SecretUnreadableError(cause);
	}
}
