import { form } from "@StryveForms/db/schema/forms";
import { and, eq, isNull, or } from "drizzle-orm";

import type { Context } from "../context";
import type { FormRow } from "./serialize";

/** Finds a form by its current slug, or by its old OpnForm slug after migration. */
export async function findPublicForm(
	db: Context["db"],
	slug: string
): Promise<FormRow | null> {
	const [row] = await db
		.select()
		.from(form)
		.where(
			and(
				or(eq(form.slug, slug), eq(form.legacySlug, slug)),
				isNull(form.deletedAt)
			)
		)
		.limit(1);
	return row ?? null;
}
