"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/i18n-provider";

import { ProfileDetailsForm } from "@/components/dashboard/profile/profile-details-form";
import { SecuritySettings } from "@/components/dashboard/profile/security-settings";
import { PreferencesPanel } from "@/components/dashboard/profile/preferences-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

function ProfileTabs() {
  const { profile } = useAuth();
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const defaultTab = searchParams.get("tab") ?? "profile";

  if (!profile) return <Skeleton className="h-96 w-full" />;

  return (
    <Tabs defaultValue={defaultTab}>
      <TabsList>
        <TabsTrigger value="profile">{t("profile.tabProfile")}</TabsTrigger>
        <TabsTrigger value="security">{t("profile.tabSecurity")}</TabsTrigger>
        <TabsTrigger value="preferences">{t("profile.tabPreferences")}</TabsTrigger>
      </TabsList>
      <TabsContent value="profile" className="mt-6">
        <ProfileDetailsForm profile={profile} />
      </TabsContent>
      <TabsContent value="security" className="mt-6">
        <SecuritySettings userId={profile.uid} />
      </TabsContent>
      <TabsContent value="preferences" className="mt-6">
        <PreferencesPanel profile={profile} />
      </TabsContent>
    </Tabs>
  );
}

export default function ProfilePage() {
  const { t } = useI18n();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("profile.title")}</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {t("profile.subtitle")}
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <ProfileTabs />
      </Suspense>
    </div>
  );
}
