"use client";

import * as React from "react";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/i18n-provider";
import { updateProfileDetails } from "@/lib/actions/profile-actions";
import { CURRENCIES } from "@/lib/currencies";
import { LANGUAGES, normalizeDashboardLanguage } from "@/lib/i18n/dashboard";
import type { UserProfile } from "@/types";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function PreferencesPanel({ profile }: { profile: UserProfile }) {
  const { t } = useI18n();
  const { updateProfile } = useAuth();
  const [language, setLanguage] = React.useState(normalizeDashboardLanguage(profile.language));
  const [currency, setCurrency] = React.useState(profile.currency);
  const [prefs, setPrefs] = React.useState(profile.notificationPrefs);
  const [submitting, setSubmitting] = React.useState(false);

  async function handleSave() {
    setSubmitting(true);
    try {
      const result = await updateProfileDetails(profile.uid, {
        language,
        currency,
        notificationPrefs: prefs,
      });
      if (result.ok) {
        updateProfile({ language, currency, notificationPrefs: prefs });
        toast.success(t("preferences.saved"));
      }
      else toast.error(result.error);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("preferences.saveError"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label>{t("preferences.language")}</Label>
            <Select value={language} onValueChange={(value) => setLanguage(normalizeDashboardLanguage(value))}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGUAGES.map((l) => (
                  <SelectItem key={l.value} value={l.value}>
                    {l.nativeLabel}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{t("preferences.currency")}</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.flag} {c.code} &middot; {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-muted-foreground text-xs">
              {t("preferences.currencyHelp")}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <h3 className="font-semibold">{t("preferences.notifications")}</h3>
          {(["email", "push", "sms"] as const).map((channel) => (
            <div key={channel} className="flex items-center justify-between">
              <Label className="capitalize">
                {t(`preferences.${channel}Notifications` as "preferences.emailNotifications" | "preferences.pushNotifications" | "preferences.smsNotifications")}
              </Label>
              <Switch
                checked={prefs[channel]}
                onCheckedChange={(checked) => setPrefs((p) => ({ ...p, [channel]: checked }))}
              />
            </div>
          ))}
        </div>

        <Button onClick={handleSave} disabled={submitting} variant="gradient" className="w-fit">
          {t("preferences.save")}
        </Button>
      </CardContent>
    </Card>
  );
}
