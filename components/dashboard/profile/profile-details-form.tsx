"use client";

import * as React from "react";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { updateOwnProfileName } from "@/lib/actions/profile-actions";
import { canSelfEditProfileName } from "@/lib/profile-access";
import type { UserProfile } from "@/types";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProfilePhotoUpload } from "./profile-photo-upload";

const fields: Array<{ label: string; value: (p: UserProfile) => string }> = [
  { label: "First name", value: (p) => p.firstName },
  { label: "Last name", value: (p) => p.lastName },
  { label: "Phone number", value: (p) => p.phone || "—" },
  { label: "Date of birth", value: (p) => p.dateOfBirth || "—" },
  { label: "Occupation", value: (p) => p.occupation || "—" },
  { label: "Address", value: (p) => p.address || "—" },
];

export function ProfileDetailsForm({ profile }: { profile: UserProfile }) {
  const { user, updateProfile } = useAuth();
  const canEditName = canSelfEditProfileName(profile.email);
  const [firstName, setFirstName] = React.useState(profile.firstName);
  const [lastName, setLastName] = React.useState(profile.lastName);
  const [submitting, setSubmitting] = React.useState(false);

  async function handleNameSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setSubmitting(true);
    try {
      const idToken = await user.getIdToken();
      const result = await updateOwnProfileName(idToken, { firstName, lastName });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setFirstName(result.firstName);
      setLastName(result.lastName);
      updateProfile({ firstName: result.firstName, lastName: result.lastName, selfManagedName: true });
      toast.success("Profile name updated.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update profile name.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-6">
        <ProfilePhotoUpload photoURL={profile.photoURL} name={`${profile.firstName} ${profile.lastName}`} onSave={async file => {
          if (!user) throw new Error("Please sign in again to change your picture.");
          const form = new FormData();
          if (file) form.set("file", file);
          const response = await fetch("/api/profile/photo", {
            method: file ? "POST" : "DELETE",
            headers: { Authorization: `Bearer ${await user.getIdToken()}` },
            ...(file ? { body: form } : {}),
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(result.error ?? "Your picture could not be saved. Try again.");
          updateProfile({ photoURL: result.photoURL, photoUpdatedAt: result.photoUpdatedAt });
          toast.success(file ? "Profile picture updated." : "Profile picture removed.");
        }} />
        <div className="flex items-center gap-4">
          <div>
            <p className="font-semibold">
              {profile.firstName} {profile.lastName}
            </p>
            <p className="text-muted-foreground text-sm">{profile.email}</p>
          </div>
        </div>

        <div className="bg-muted/50 flex items-start gap-2.5 rounded-xl p-3.5 text-sm">
          <ShieldCheck className="text-primary mt-0.5 size-4 shrink-0" />
          <p className="text-muted-foreground">
            {canEditName
              ? "You have access to update your profile name. Other identity and KYC details remain protected."
              : "For your security, identity and KYC details can’t be self-edited. Contact support to request a change."}
          </p>
        </div>

        {canEditName && (
          <form onSubmit={handleNameSave} className="rounded-xl border p-4">
            <div className="mb-4">
              <h3 className="font-semibold">Edit profile name</h3>
              <p className="text-muted-foreground text-sm">
                This name appears throughout your NovaBank dashboard.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="profile-first-name">First name</Label>
                <Input
                  id="profile-first-name"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                  autoComplete="given-name"
                  maxLength={50}
                  required
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="profile-last-name">Last name</Label>
                <Input
                  id="profile-last-name"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                  autoComplete="family-name"
                  maxLength={50}
                  required
                />
              </div>
            </div>
            <Button
              type="submit"
              variant="gradient"
              className="mt-4"
              disabled={submitting || !firstName.trim() || !lastName.trim()}
            >
              {submitting ? "Saving…" : "Save name"}
            </Button>
          </form>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map((field) => (
            <div key={field.label} className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs">{field.label}</span>
              <span className="font-medium">{field.value(profile)}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
