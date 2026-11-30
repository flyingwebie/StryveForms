/** Variables usable in chat messages besides the form's own fields. */
export const SYSTEM_VARIABLE_IDS = {
	formTitle: "sf:form_title",
	submissionId: "sf:submission_id",
	submissionsUrl: "sf:submissions_url",
	submittedAt: "sf:submitted_at",
} as const;

export const SYSTEM_VARIABLES = [
	{ id: SYSTEM_VARIABLE_IDS.formTitle, label: "Form title" },
	{ id: SYSTEM_VARIABLE_IDS.submittedAt, label: "Submitted at" },
	{ id: SYSTEM_VARIABLE_IDS.submissionId, label: "Submission ID" },
	{ id: SYSTEM_VARIABLE_IDS.submissionsUrl, label: "Submissions link" },
] as const;
