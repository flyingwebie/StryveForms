import type { AppRouter } from "@StryveForms/api/routers/index";
import { t } from "@StryveForms/i18n/t";
import type { TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";

/*
 * The API answers in English. Its fixed messages are in the app's catalogs, so
 * they can be shown in the reader's language; any other message stays as is.
 */

export const translateErrors: TRPCLink<AppRouter> =
	() =>
	({ next, op }) =>
		observable((observer) =>
			next(op).subscribe({
				complete: () => observer.complete(),
				error: (error) => {
					error.message = t(error.message);
					observer.error(error);
				},
				next: (value) => observer.next(value),
			})
		);

/** `fetch` for the auth client, which reads the message from the response. */
export async function fetchWithTranslatedErrors(
	input: RequestInfo | URL,
	init?: RequestInit
): Promise<Response> {
	const response = await fetch(input, init);
	if (response.ok) {
		return response;
	}
	const body: unknown = await response
		.clone()
		.json()
		.catch(() => null);
	if (
		typeof body !== "object" ||
		body === null ||
		!("message" in body) ||
		typeof body.message !== "string"
	) {
		return response;
	}
	return Response.json(
		{ ...body, message: t(body.message) },
		{ headers: response.headers, status: response.status }
	);
}
