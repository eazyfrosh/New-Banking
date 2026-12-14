import "server-only";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { parseProfilePhoto, type ProfilePhoto } from "@/lib/profile-photo";

/** Newer photo edits win, including removals, without replacing identity fields. */
export async function mergeProfilePhoto(uid: string, incoming?: ProfilePhoto): Promise<ProfilePhoto | undefined> {
  const db = getAdminDb();
  const ref = db.collection(COLLECTIONS.users).doc(uid);
  return db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new Error("Profile not found.");
    const data = snapshot.data()!;
    const current = data.photoUpdatedAt ? parseProfilePhoto({ photoURL: data.photoURL ?? "", photoUpdatedAt: data.photoUpdatedAt }) : undefined;
    if (incoming && (!current || incoming.photoUpdatedAt > current.photoUpdatedAt)) {
      tx.update(ref, incoming);
      return incoming;
    }
    return current;
  });
}
