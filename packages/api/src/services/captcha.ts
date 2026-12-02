import type { AppConfig } from "../context";

const VERIFY_URLS = {
	hcaptcha: "https://api.hcaptcha.com/siteverify",
	recaptcha: "https://www.google.com/recaptcha/api/siteverify",
	turnstile: "https://challenges.cloudflare.com/turnstile/v0/siteverify",
} as const;

export type CaptchaProvider = keyof typeof VERIFY_URLS;

function secretFor(
	config: AppConfig,
	provider: CaptchaProvider
): string | undefined {
	switch (provider) {
		case "hcaptcha":
			return config.captcha.hcaptchaSecret;
		case "recaptcha":
			return config.captcha.recaptchaSecret;
		default:
			return config.captcha.turnstileSecret;
	}
}

/** True when this instance can really check this provider's tokens. */
export function canEnforceCaptcha(
	config: AppConfig,
	provider: string
): boolean {
	return (
		provider in VERIFY_URLS &&
		Boolean(secretFor(config, provider as CaptchaProvider))
	);
}

function siteKeyFor(
	config: AppConfig,
	provider: CaptchaProvider
): string | undefined {
	switch (provider) {
		case "hcaptcha":
			return config.captcha.hcaptchaSiteKey;
		case "recaptcha":
			return config.captcha.recaptchaSiteKey;
		default:
			return config.captcha.turnstileSiteKey;
	}
}

/**
 * True when a form can switch to this provider and keep taking submissions:
 * the server can check tokens (secret) and the hosted form can show the
 * widget (a site key the server sends with the form). A site key only baked
 * into the web build (`VITE_*_SITE_KEY`) isn't visible here, so it doesn't count.
 */
export function canUseCaptchaProvider(
	config: AppConfig,
	provider: string
): boolean {
	return (
		canEnforceCaptcha(config, provider) &&
		Boolean(siteKeyFor(config, provider as CaptchaProvider))
	);
}

/**
 * Checks a captcha token with the provider. Returns true when the instance
 * has no secret configured for that provider (captcha can't be enforced).
 */
export async function verifyCaptcha(
	config: AppConfig,
	provider: CaptchaProvider,
	token: string | undefined,
	ip: string | null
): Promise<boolean> {
	const secret = secretFor(config, provider);
	if (!secret) {
		return true;
	}
	if (!token) {
		return false;
	}
	const body = new URLSearchParams({ response: token, secret });
	if (ip) {
		body.set("remoteip", ip);
	}
	try {
		const response = await fetch(VERIFY_URLS[provider], {
			body,
			method: "POST",
		});
		const result = (await response.json()) as { success?: boolean };
		return result.success === true;
	} catch {
		return false;
	}
}
