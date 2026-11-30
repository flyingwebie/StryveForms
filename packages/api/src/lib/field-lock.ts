/**
 * "Lock field IDs": a form connected to someone else's website. The website
 * sends answers keyed by field id to this form's link, so renaming or
 * removing a field, or changing the link, would silently lose answers.
 * While the lock is on, those changes are refused with a clear message.
 */
import { isInputType } from "@StryveForms/forms/blocks";
import { missingFieldIds } from "@StryveForms/forms/website";
import { TRPCError } from "@trpc/server";

import type { FormRow } from "./serialize";

type LockedForm = Pick<FormRow, "lockFieldIds" | "properties">;

const HOW_TO_UNLOCK =
	"Turn off “Lock field IDs” under Share → Your own form first, and update your website to match.";

/** Throws when a locked form would lose an answerable field id. */
export function assertFieldIdsKept(
	row: LockedForm,
	next: readonly { id: string }[]
) {
	if (!row.lockFieldIds) {
		return;
	}
	const inputIds = (row.properties as { id: string; type: string }[])
		.filter((field) => isInputType(field.type))
		.map((field) => field.id);
	const missing = missingFieldIds(inputIds, next);
	if (missing.length === 0) {
		return;
	}
	throw new TRPCError({
		code: "BAD_REQUEST",
		message: `A website uses this form's field IDs, so ${missing.join(", ")} can't be renamed or removed. ${HOW_TO_UNLOCK}`,
	});
}

/** Throws when a locked form's link would change. */
export function assertSlugKept(row: Pick<FormRow, "lockFieldIds">) {
	if (row.lockFieldIds) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: `A website sends answers to this form's link, so it can't be changed. ${HOW_TO_UNLOCK}`,
		});
	}
}
