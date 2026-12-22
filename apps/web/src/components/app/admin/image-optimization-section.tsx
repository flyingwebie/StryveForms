import { t } from "@StryveForms/i18n/t";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";
import { Slider } from "@StryveForms/ui/components/slider";
import { Switch } from "@StryveForms/ui/components/switch";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { formatTrpcError } from "@/lib/format-trpc-error";
import { useTRPC } from "@/utils/trpc";

import { SettingsRow, SettingsSection } from "./settings-row";

const DIMENSION_LABELS: Record<number, string> = {
	1280: t("1280 px — small, fine for web"),
	1600: "1600 px",
	2048: t("2048 px — recommended"),
	2560: "2560 px",
	3840: t("3840 px — 4K, largest files"),
};

/**
 * Admin → Images & uploads: how uploaded photos are shrunk before they're
 * stored. On by default; applies to form uploads, images added in the form
 * builder and files brought in by an import.
 */
export default function ImageOptimizationSection() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const settings = useQuery(trpc.media.admin.imageOptimization.queryOptions());
	const [quality, setQuality] = useState<number | null>(null);

	useEffect(() => {
		if (settings.data) {
			setQuality(settings.data.imageQuality);
		}
	}, [settings.data]);

	const save = useMutation(
		trpc.media.admin.saveImageOptimization.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.media.admin.imageOptimization.queryKey(),
				});
				toast.success(t("Upload settings saved"));
			},
		})
	);

	if (!settings.data) {
		return null;
	}
	const { data } = settings;
	const off = !data.optimizeImages;

	return (
		<SettingsSection
			description={t(
				"Phone photos are often 5–15 MB. Shrinking them before they're stored keeps the storage server from filling up, and they still look sharp on screen and in PDFs."
			)}
			title={t("Uploaded images")}
		>
			<SettingsRow
				description={t(
					"Applies to new uploads in forms, images added in the form builder and files brought in by an import. Photos keep their format (JPEG stays JPEG). Videos and documents are stored as they are."
				)}
				label={t("Optimise uploaded images")}
			>
				<Switch
					aria-label={t("Optimise uploaded images")}
					checked={data.optimizeImages}
					disabled={save.isPending}
					onCheckedChange={(optimizeImages) => save.mutate({ optimizeImages })}
				/>
			</SettingsRow>

			<SettingsRow
				description={t(
					"Images larger than this are scaled down so their longest side fits. Smaller images are never enlarged."
				)}
				htmlFor="image-max-dimension"
				label={t("Maximum size")}
			>
				<NativeSelect
					disabled={off || save.isPending}
					id="image-max-dimension"
					onChange={(event) =>
						save.mutate({ maxImageDimension: Number(event.target.value) })
					}
					value={String(data.maxImageDimension)}
				>
					{data.dimensions.map((size) => (
						<NativeSelectOption key={size} value={String(size)}>
							{DIMENSION_LABELS[size] ?? t("{size} px", { size })}
						</NativeSelectOption>
					))}
				</NativeSelect>
			</SettingsRow>

			<SettingsRow
				description={t(
					"Lower means smaller files. 80% is hard to tell apart from the original."
				)}
				label={t("Quality · {quality}%", {
					quality: quality ?? data.imageQuality,
				})}
			>
				<Slider
					aria-label={t("Image quality")}
					disabled={off || save.isPending}
					max={data.qualityRange.max}
					min={data.qualityRange.min}
					onValueChange={(value) =>
						setQuality(Array.isArray(value) ? (value[0] ?? null) : value)
					}
					onValueCommitted={(value) => {
						const next = Array.isArray(value) ? value[0] : value;
						if (typeof next === "number" && next !== data.imageQuality) {
							save.mutate({ imageQuality: next });
						}
					}}
					step={5}
					value={[quality ?? data.imageQuality]}
				/>
			</SettingsRow>

			<SettingsRow
				description={t(
					"Removes the camera model, date taken and GPS location from photos. Respondents often don't know their photos carry where they live."
				)}
				label={t("Remove photo details and location")}
			>
				<Switch
					aria-label={t("Remove photo details and location")}
					checked={data.stripImageMetadata}
					disabled={off || save.isPending}
					onCheckedChange={(stripImageMetadata) =>
						save.mutate({ stripImageMetadata })
					}
				/>
			</SettingsRow>
		</SettingsSection>
	);
}
