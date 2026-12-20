import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";

import { normalizeTransactionNote, provisionSsoUser, type NexovaTransaction } from "@/lib/actions/sso";
import { parseProfilePhoto, type ProfilePhoto } from "@/lib/profile-photo";
import { parseLinkedAccount, type LinkedAccount } from "@/lib/actions/linked-account";
import { parseDeletedTransactions, type DeletedTransaction } from "@/lib/actions/ledger-sync";
import { parseSyncedAccountStatus, type SyncedAccountStatus } from "@/lib/actions/account-status";

interface ProvisionBody {
  supportProfileId?: string;
  accountStatus?: SyncedAccountStatus;
  deletedTransactions?: DeletedTransaction[];
  ledgerAccount?: LinkedAccount;
  profilePhoto?: ProfilePhoto;
  ledgerSyncVersion?: number;
  bankingProfileId?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  password?: string;
  balance?: number;
  transactions?: NexovaTransaction[];
}

function isValidSecret(provided: string | null): boolean {
  const expected = process.env.NOVABANK_SSO_SHARED_SECRET;
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Server-to-server only: called by Nexova's Makeketplace backend after it
 * has already verified the caller's own identity and banking session.
 * Never called directly from a browser - the shared secret is the only
 * thing gating this, so it must never be exposed to any client.
 */
export async function POST(request: Request) {
  if (!isValidSecret(request.headers.get("x-sso-secret"))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as ProvisionBody | null;
  const email = body?.email?.trim().toLowerCase();
  const firstName = body?.firstName?.trim();
  const lastName = body?.lastName?.trim();
  if (!email || !firstName || typeof lastName !== "string") {
    return NextResponse.json({ error: "email, firstName, and lastName are required." }, { status: 400 });
  }
  const password = body?.password;
  let accountStatus: SyncedAccountStatus | undefined;
  try { accountStatus = body?.accountStatus === undefined ? undefined : parseSyncedAccountStatus(body.accountStatus); }
  catch { return NextResponse.json({ error: "Invalid account status." }, { status: 400 }); }
  if (accountStatus && ![2, 3].includes(body?.ledgerSyncVersion ?? 0)) return NextResponse.json({ error: "Account status requires ledger synchronization." }, { status: 400 });
  let deletedTransactions: DeletedTransaction[] | undefined;
  try { if (body?.deletedTransactions !== undefined) deletedTransactions = parseDeletedTransactions(body.deletedTransactions); }
  catch { return NextResponse.json({ error: "Invalid deleted transactions." }, { status: 400 }); }
  let ledgerAccount: LinkedAccount | undefined;
  try { if (body?.ledgerSyncVersion === 3) ledgerAccount = parseLinkedAccount(body.ledgerAccount); }
  catch { return NextResponse.json({ error: "Invalid linked account." }, { status: 400 }); }
  let profilePhoto: ProfilePhoto | undefined;
  try { profilePhoto = parseProfilePhoto(body?.profilePhoto); }
  catch { return NextResponse.json({ error: "Invalid profile photo." }, { status: 400 }); }
  if (password !== undefined && (typeof password !== "string" || password.length < 8)) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }

  const balance = typeof body?.balance === "number" && Number.isFinite(body.balance) ? body.balance : undefined;
  const transactions = Array.isArray(body?.transactions) ? body.transactions : undefined;
  try { transactions?.forEach(tx => normalizeTransactionNote(tx.note, tx.noteType)); }
  catch { return NextResponse.json({ error: "Invalid transaction note or warning." }, { status: 400 }); }
  if (body?.bankingProfileId !== undefined && (typeof body.bankingProfileId !== "string" || !/^bank_[a-f0-9-]{36}$/.test(body.bankingProfileId))) return NextResponse.json({ error: "Invalid banking profile." }, { status: 400 });
  if (body?.supportProfileId !== undefined && (typeof body.supportProfileId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(body.supportProfileId) || (body.bankingProfileId && body.supportProfileId !== body.bankingProfileId))) return NextResponse.json({ error: "Invalid demo support profile." }, { status: 400 });
  const result = await provisionSsoUser({
    ...(body?.supportProfileId ? { supportProfileId: body.supportProfileId } : {}),
    accountStatus,
    deletedTransactions,
    email,
    profilePhoto,
    firstName,
    lastName,
    password,
    balance,
    transactions,
    bankingProfileId: body?.bankingProfileId,
    ledgerSyncVersion: body?.ledgerSyncVersion,
    ledgerAccount,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 502 });
  }

  return NextResponse.json({ token: result.token, ...(result.accountStatus ? { accountStatus: result.accountStatus } : {}), ...(result.profilePhoto ? { profilePhoto: result.profilePhoto } : {}), ...(result.nativeLedger ? { deletedTransactionIds: result.deletedTransactionIds, ledgerSyncVersion: result.ledgerSyncVersion, ...(result.linkedAccountId ? { linkedAccountId: result.linkedAccountId } : {}), nativeLedger: result.nativeLedger } : {}) });
}
