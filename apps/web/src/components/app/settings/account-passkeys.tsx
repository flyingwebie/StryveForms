import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@StryveForms/ui/components/dialog";
import { Input } from "@StryveForms/ui/components/input";
import { Label } from "@StryveForms/ui/components/label";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@StryveForms/ui/components/table";
import { getAuthenticatorName } from "@better-auth/passkey";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FingerprintIcon, PlusIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/app/confirm-dialog";
import { SettingsSection } from "@/components/app/settings-shell";
import { authClient } from "@/lib/auth-client";
import { dateLocale } from "@/lib/i18n";

interface PasskeyRow {
	aaguid?: string | null;
	createdAt: string | Date;
	deviceType: string;
	id: string;
	name?: string | null;
}

const PASSKEYS_QUERY_KEY = ["account", "passkeys"];

function useListPasskeys() {
	return useQuery({
		queryFn: async () => {
			const { data, error } = await authClient.passkey.listUserPasskeys();
			if (error) {
				throw new Error(error.message || t("Couldn't load passkeys"));
			}
			return (data ?? []) as PasskeyRow[];
		},
		queryKey: PASSKEYS_QUERY_KEY,
	});
}

/** A passkey's display label: its own name, or the authenticator model, or a generic fallback. */
function passkeyLabel(passkey: PasskeyRow): string {
	return (
		passkey.name?.trim() ||
		getAuthenticatorName(passkey.aaguid ?? undefined) ||
		t("Passkey")
	);
}

function deviceTypeLabel(deviceType: string): string {
	return deviceType === "multiDevice"
		? t("Synced across your devices")
		: t("This device only");
}

/** Names a new passkey, then runs the browser's WebAuthn registration ceremony. */
function AddPasskeyDialog({
	onAdded,
	onOpenChange,
	open,
}: {
	onAdded: () => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		if (open) {
			setName("");
		}
	}, [open]);

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="rounded-xl">
				<DialogHeader>
					<DialogTitle>{t("Add a passkey")}</DialogTitle>
					<DialogDescription>
						{t(
							"Your browser or device will ask you to confirm with your fingerprint, face, PIN, or a security key."
						)}
					</DialogDescription>
				</DialogHeader>
				<div className="space-y-2">
					<Label htmlFor="passkey-name">{t("Name")}</Label>
					<Input
						id="passkey-name"
						onChange={(event) => setName(event.target.value)}
						placeholder={t("e.g. My laptop")}
						value={name}
					/>
				</div>
				<DialogFooter>
					<Button
						disabled={busy}
						onClick={async () => {
							setBusy(true);
							const { error } = await authClient.passkey.addPasskey({
								name: name.trim() || undefined,
							});
							setBusy(false);
							if (error) {
								toast.error(error.message || t("Couldn't add that passkey"));
								return;
							}
							onOpenChange(false);
							onAdded();
							toast.success(t("Passkey added"));
						}}
						type="button"
					>
						{busy ? t("Waiting for your device…") : t("Continue")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/** Renames an existing passkey. */
function RenamePasskeyDialog({
	onOpenChange,
	onRenamed,
	open,
	passkey,
}: {
	onOpenChange: (open: boolean) => void;
	onRenamed: () => void;
	open: boolean;
	passkey: PasskeyRow | null;
}) {
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		if (open) {
			setName(passkey ? passkeyLabel(passkey) : "");
		}
	}, [open, passkey]);

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="rounded-xl">
				<DialogHeader>
					<DialogTitle>{t("Rename passkey")}</DialogTitle>
				</DialogHeader>
				<div className="space-y-2">
					<Label htmlFor="passkey-rename">{t("Name")}</Label>
					<Input
						id="passkey-rename"
						onChange={(event) => setName(event.target.value)}
						value={name}
					/>
				</div>
				<DialogFooter>
					<Button
						disabled={!name.trim() || busy || !passkey}
						onClick={async () => {
							if (!passkey) {
								return;
							}
							setBusy(true);
							const { error } = await authClient.passkey.updatePasskey({
								id: passkey.id,
								name: name.trim(),
							});
							setBusy(false);
							if (error) {
								toast.error(error.message || t("Couldn't rename that passkey"));
								return;
							}
							onOpenChange(false);
							onRenamed();
						}}
						type="button"
					>
						{busy ? t("Saving…") : t("Save")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/** Settings → Account → Passkeys: list, add, rename, delete. */
export default function AccountPasskeysCard() {
	const passkeys = useListPasskeys();
	const queryClient = useQueryClient();
	const [addOpen, setAddOpen] = useState(false);
	const [renameTarget, setRenameTarget] = useState<PasskeyRow | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<PasskeyRow | null>(null);
	const [deleting, setDeleting] = useState(false);

	const invalidate = () =>
		queryClient.invalidateQueries({ queryKey: PASSKEYS_QUERY_KEY });

	return (
		<SettingsSection
			description={t(
				"Sign in without a password using Face ID, Touch ID, or a security key."
			)}
			title={
				<span className="flex items-center justify-between gap-3">
					{t("Passkeys")}
					<Button onClick={() => setAddOpen(true)} size="sm" type="button">
						<PlusIcon /> {t("Add passkey")}
					</Button>
				</span>
			}
		>
			<div className="py-4">
				{passkeys.data && passkeys.data.length > 0 ? (
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>{t("Name")}</TableHead>
								<TableHead>{t("Created")}</TableHead>
								<TableHead>{t("Last used")}</TableHead>
								<TableHead className="w-28" />
							</TableRow>
						</TableHeader>
						<TableBody>
							{passkeys.data.map((passkey) => (
								<TableRow key={passkey.id}>
									<TableCell className="flex items-center gap-2 font-medium">
										<FingerprintIcon className="size-4 text-muted-foreground" />
										{passkeyLabel(passkey)}
									</TableCell>
									<TableCell className="text-muted-foreground">
										{new Date(passkey.createdAt).toLocaleDateString(
											dateLocale()
										)}
									</TableCell>
									<TableCell className="text-muted-foreground">
										{deviceTypeLabel(passkey.deviceType)}
									</TableCell>
									<TableCell className="text-right">
										<Button
											onClick={() => setRenameTarget(passkey)}
											size="sm"
											variant="ghost"
										>
											{t("Rename")}
										</Button>
										<Button
											className="text-destructive hover:bg-destructive/10 hover:text-destructive"
											onClick={() => setDeleteTarget(passkey)}
											size="sm"
											variant="ghost"
										>
											{t("Delete")}
										</Button>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				) : (
					<p className="text-muted-foreground text-sm">
						{t(
							"No passkeys yet. Add one to sign in without typing your password."
						)}
					</p>
				)}
			</div>

			<AddPasskeyDialog
				onAdded={invalidate}
				onOpenChange={setAddOpen}
				open={addOpen}
			/>
			<RenamePasskeyDialog
				onOpenChange={(open) => !open && setRenameTarget(null)}
				onRenamed={invalidate}
				open={renameTarget !== null}
				passkey={renameTarget}
			/>
			<ConfirmDialog
				description={t(
					'You won\'t be able to sign in with "{value}" anymore. Your password (and other passkeys) still work.',
					{
						value: deleteTarget
							? passkeyLabel(deleteTarget)
							: t("this passkey"),
					}
				)}
				loading={deleting}
				onConfirm={async () => {
					if (!deleteTarget) {
						return;
					}
					setDeleting(true);
					const { error } = await authClient.passkey.deletePasskey({
						id: deleteTarget.id,
					});
					setDeleting(false);
					if (error) {
						toast.error(error.message || t("Couldn't delete that passkey"));
						return;
					}
					setDeleteTarget(null);
					invalidate();
					toast.success(t("Passkey deleted"));
				}}
				onOpenChange={(open) => !open && setDeleteTarget(null)}
				open={deleteTarget !== null}
				title={t("Delete this passkey?")}
			/>
		</SettingsSection>
	);
}
