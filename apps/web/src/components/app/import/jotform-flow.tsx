import type { ImportPreview } from "@StryveForms/api/services/import/preview";
import { t } from "@StryveForms/i18n/t";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

import AnalyseStep from "./analyse-step";
import JotformConnectStep, {
	type JotformConnection,
} from "./jotform-connect-step";
import JotformSelectStep, { type JotformChoice } from "./jotform-select-step";
import type { ImportTarget } from "./progress-step";
import ReviewStep from "./review-step";
import WizardSteps from "./wizard-steps";

const DEFAULT_CHOICE: JotformChoice = {
	formIds: [],
	options: { files: true, integrations: true, submissions: true },
	targetWorkspaceId: "new",
};

function optionSummary(options: JotformChoice["options"]): string[] {
	const parts = [options.submissions ? t("Submissions") : t("No submissions")];
	if (options.submissions && options.files) {
		parts.push("files");
	}
	if (options.integrations) {
		parts.push("notifications & webhooks");
	}
	return parts;
}

export default function JotformFlow({
	onCancel,
	onStarted,
}: {
	onCancel: () => void;
	onStarted: (jobId: string, targets: ImportTarget[]) => void;
}) {
	const trpc = useTRPC();
	const workspaces = useQuery(trpc.workspace.list.queryOptions());
	const [connection, setConnection] = useState<JotformConnection | null>(null);
	const [choice, setChoice] = useState<JotformChoice>(DEFAULT_CHOICE);
	const [preview, setPreview] = useState<ImportPreview | null>(null);
	const [keepConnected, setKeepConnected] = useState(true);
	const [analysisId, setAnalysisId] = useState<string | null>(null);
	const showPreview = useCallback((result: ImportPreview) => {
		setAnalysisId(null);
		setPreview(result);
	}, []);

	const payload = connection
		? {
				connectionId: connection.connectionId,
				formIds: choice.formIds,
				options: {
					...choice.options,
					files: choice.options.submissions && choice.options.files,
				},
				targetWorkspaceId: choice.targetWorkspaceId,
			}
		: null;

	const review = useMutation(
		trpc.importer.jotform.preview.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: (data) => setAnalysisId(data.taskId),
		})
	);
	const start = useMutation(
		trpc.importer.jotform.start.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: (data) => {
				const target = (workspaces.data ?? []).find(
					(w) => w.id === choice.targetWorkspaceId
				);
				onStarted(data.jobId, [
					target
						? { label: target.name, workspaceId: target.id }
						: { label: t("JotForm workspace"), workspaceId: null },
				]);
			},
		})
	);

	let step = 0;
	let content: ReactNode;
	if (!(connection && payload)) {
		content = (
			<JotformConnectStep
				onCancel={onCancel}
				onConnected={(data) => {
					setConnection(data);
					setChoice(DEFAULT_CHOICE);
				}}
			/>
		);
	} else if (preview) {
		step = 2;
		content = (
			<ReviewStep
				keepConnected={keepConnected}
				onBack={() => setPreview(null)}
				onKeepConnectedChange={setKeepConnected}
				onStart={() => start.mutate({ ...payload, keepConnected })}
				options={optionSummary(payload.options)}
				preview={preview}
				sourceName="JotForm"
				starting={start.isPending}
			/>
		);
	} else if (analysisId) {
		step = 2;
		content = (
			<AnalyseStep
				onBack={() => setAnalysisId(null)}
				onDone={showPreview}
				sourceName="JotForm"
				taskId={analysisId}
			/>
		);
	} else {
		step = 1;
		content = (
			<JotformSelectStep
				choice={choice}
				connection={connection}
				onBack={() => setConnection(null)}
				onChange={setChoice}
				onReview={() => review.mutate(payload)}
				reviewing={review.isPending}
			/>
		);
	}

	return (
		<div className="space-y-6">
			<WizardSteps current={step} />
			{content}
		</div>
	);
}
