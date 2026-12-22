import { t } from "@StryveForms/i18n/t";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@StryveForms/ui/components/tabs";
import { useState } from "react";

import SignInForm from "@/components/sign-in-form";
import SignUpForm from "@/components/sign-up-form";

type Tab = "sign-in" | "sign-up";

interface Heading {
	subtitle: string;
	title: string;
}

function defaultHeadings(): Record<Tab, Heading> {
	return {
		"sign-in": {
			subtitle: t("Sign in to manage your forms and responses."),
			title: t("Welcome back"),
		},
		"sign-up": {
			subtitle: t("It only takes a minute to get started."),
			title: t("Create your account"),
		},
	};
}

/** Who an invite link is for: the card then greets them and only offers that address. */
export interface AuthCardInvite {
	email: string;
	inviterName: string | null;
	workspaceName: string;
}

function inviteHeadings(invite: AuthCardInvite): Record<Tab, Heading> {
	const subtitle = invite.inviterName
		? t("{inviterName} invited {email} to join {workspaceName}.", {
				inviterName: invite.inviterName,
				email: invite.email,
				workspaceName: invite.workspaceName,
			})
		: t("{email} was invited to join {workspaceName}.", {
				email: invite.email,
				workspaceName: invite.workspaceName,
			});
	return {
		"sign-in": { subtitle, title: t("Sign in to accept your invite") },
		"sign-up": { subtitle, title: t("Create your account to join") },
	};
}

/**
 * The sign-in / create-account card embedded in the branded homepage, login,
 * register and invite pages. With an `invite`, creating an account is always
 * offered: the server lets an invited address register even when sign-up is
 * closed.
 */
export default function AuthCard({
	defaultTab,
	invite,
	onTabChange,
	redirectTo,
	registrationOpen: instanceRegistrationOpen,
}: {
	defaultTab: Tab;
	invite?: AuthCardInvite;
	onTabChange?: (tab: Tab) => void;
	redirectTo?: string;
	registrationOpen: boolean;
}) {
	const registrationOpen = instanceRegistrationOpen || Boolean(invite);
	const [tab, setTab] = useState<Tab>(
		registrationOpen ? defaultTab : "sign-in"
	);
	// While the sign-in form is showing its 2FA step, the card drops its own
	// heading and tabs so the 2FA screen can own the whole card (see design).
	const [twoFactorActive, setTwoFactorActive] = useState(false);
	const heading = (invite ? inviteHeadings(invite) : defaultHeadings())[tab];

	return (
		<div className="w-full rounded-2xl border bg-card p-6 text-card-foreground shadow-black/5 shadow-xl sm:p-8 dark:shadow-black/40">
			{twoFactorActive ? null : (
				<div className="mb-6 space-y-1">
					<h2 className="font-semibold text-xl tracking-tight">
						{heading.title}
					</h2>
					<p className="text-muted-foreground text-sm">{heading.subtitle}</p>
				</div>
			)}
			{registrationOpen ? (
				<Tabs
					onValueChange={(value) => {
						setTab(value as Tab);
						onTabChange?.(value as Tab);
					}}
					value={tab}
				>
					{twoFactorActive ? null : (
						<TabsList className="grid w-full grid-cols-2">
							<TabsTrigger value="sign-in">{t("Sign in")}</TabsTrigger>
							<TabsTrigger value="sign-up">{t("Create account")}</TabsTrigger>
						</TabsList>
					)}
					<TabsContent
						className={twoFactorActive ? undefined : "pt-5"}
						value="sign-in"
					>
						<SignInForm
							email={invite?.email}
							onTwoFactorActiveChange={setTwoFactorActive}
							redirectTo={redirectTo}
						/>
					</TabsContent>
					<TabsContent className="pt-5" value="sign-up">
						<SignUpForm email={invite?.email} redirectTo={redirectTo} />
					</TabsContent>
				</Tabs>
			) : (
				<div className="space-y-5">
					<SignInForm
						onTwoFactorActiveChange={setTwoFactorActive}
						redirectTo={redirectTo}
					/>
					{twoFactorActive ? null : (
						<p className="rounded-lg bg-muted px-3 py-2 text-center text-muted-foreground text-xs">
							{t(
								"New accounts are by invitation only. Ask an administrator to invite you."
							)}
						</p>
					)}
				</div>
			)}
		</div>
	);
}
