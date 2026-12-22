import { findDuplicateFieldIds } from "@StryveForms/forms/field-ids";
import type { FormField } from "@StryveForms/forms/types";
import { t } from "@StryveForms/i18n/t";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";
import type { SaveStatus } from "../types";
import { useEditor } from "./editor-context";

const AUTOSAVE_DELAY_MS = 2000;

/**
 * Debounced autosave plus an explicit `save()` for the Save button / ⌘S.
 * Tracks dirty state via the editor's version counter so a save in flight
 * doesn't get clobbered by a stale success callback.
 */
export function useAutosave() {
	const { markSaved, meta, readOnly, state } = useEditor();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [status, setStatus] = useState<SaveStatus>("saved");
	const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const savingVersionRef = useRef(0);
	/** Don't retry a refused version on a timer; the next edit or ⌘S does. */
	const failedVersionRef = useRef<number | null>(null);

	const mutation = useMutation(
		trpc.form.update.mutationOptions({
			onError: (error) => {
				failedVersionRef.current = savingVersionRef.current;
				setStatus("error");
				toast.error(t("Couldn't save your changes"), {
					description: error.message,
				});
			},
			onSuccess: () => {
				failedVersionRef.current = null;
				// Only what was sent: edits made meanwhile still need saving.
				markSaved(savingVersionRef.current);
				setStatus("saved");
				queryClient.invalidateQueries({
					queryKey: trpc.form.get.queryKey({ id: meta.id }),
				});
			},
		})
	);

	const dirty = state.version !== state.savedVersion;
	const duplicateIds = findDuplicateFieldIds(
		state.settings.properties as FormField[]
	);
	const hasDuplicateIds = duplicateIds.length > 0;

	// Toast once per time duplicates appear (not on every debounce tick).
	useEffect(() => {
		if (!(dirty && hasDuplicateIds)) {
			return;
		}
		toast.error(t("Can't save: duplicate field id"), {
			description: t(
				'"{value}" is used by more than one field. Give each field a unique id in its settings.',
				{ value: duplicateIds[0] }
			),
		});
	}, [dirty, hasDuplicateIds, duplicateIds[0]]);

	const saveRef = useRef(() => {
		/* assigned below */
	});
	saveRef.current = () => {
		if (readOnly || !dirty || mutation.isPending) {
			return;
		}
		if (hasDuplicateIds) {
			setStatus("error");
			return;
		}
		savingVersionRef.current = state.version;
		setStatus("saving");
		mutation.mutate({ data: state.settings, id: meta.id });
	};

	useEffect(() => {
		if (readOnly || !dirty) {
			setStatus((current) => (dirty ? current : "saved"));
			return;
		}
		if (hasDuplicateIds) {
			setStatus("error");
			return;
		}
		if (mutation.isPending || failedVersionRef.current === state.version) {
			return;
		}
		setStatus("unsaved");
		if (timeoutRef.current) {
			clearTimeout(timeoutRef.current);
		}
		timeoutRef.current = setTimeout(() => {
			saveRef.current();
		}, AUTOSAVE_DELAY_MS);
		return () => {
			if (timeoutRef.current) {
				clearTimeout(timeoutRef.current);
			}
		};
	}, [dirty, readOnly, hasDuplicateIds, mutation.isPending, state.version]);

	return {
		dirty,
		save: () => saveRef.current(),
		status,
	};
}
