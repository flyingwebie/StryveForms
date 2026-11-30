import type { Context, Next } from "hono";

import { clientIp } from "./context";

interface Bucket {
	count: number;
	resetAt: number;
}

export interface Limiter {
	/** Counts one request for `key`. `retryAfter` (seconds) is set when it is over the limit. */
	check: (key: string) => { ok: boolean; retryAfter: number };
}

/**
 * Small in-memory fixed-window counter.
 * Good enough for a single server; use a shared store when running several.
 */
export function createLimiter({
	limit,
	windowMs,
}: {
	limit: number;
	windowMs: number;
}): Limiter {
	const buckets = new Map<string, Bucket>();
	let lastSweep = Date.now();

	return {
		check(key) {
			const now = Date.now();
			if (now - lastSweep > windowMs) {
				for (const [name, bucket] of buckets) {
					if (bucket.resetAt <= now) {
						buckets.delete(name);
					}
				}
				lastSweep = now;
			}
			const bucket = buckets.get(key);
			if (!bucket || bucket.resetAt <= now) {
				buckets.set(key, { count: 1, resetAt: now + windowMs });
				return { ok: true, retryAfter: 0 };
			}
			bucket.count += 1;
			return {
				ok: bucket.count <= limit,
				retryAfter: Math.ceil((bucket.resetAt - now) / 1000),
			};
		},
	};
}

/** Rate-limit middleware keyed by client IP. */
export function rateLimit(options: { limit: number; windowMs: number }) {
	const limiter = createLimiter(options);

	return async (c: Context, next: Next) => {
		const result = limiter.check(clientIp(c) ?? "unknown");
		if (!result.ok) {
			c.header("Retry-After", String(result.retryAfter));
			return c.json(
				{ message: "Too many requests. Please try again in a moment." },
				429
			);
		}
		await next();
	};
}
