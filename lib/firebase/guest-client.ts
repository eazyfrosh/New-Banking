import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";

import { readFirebaseClientEnv } from "@/lib/firebase/env";

/**
 * A second, separately named Firebase app instance ("guest-chat"), used
 * only by the public homepage's chat widget for anonymous visitors.
 *
 * The rest of this app's AuthProvider/ProtectedRoute/etc. all assume a
 * signed-in Firebase user implies a real registered customer with a
 * users/{uid} Firestore doc - ProtectedRoute redirects an unverified user
 * to /verify-email, for instance. An anonymous session sharing the main
 * getFirebaseAuth() singleton would leak into that global state on every
 * page, not just the homepage. Giving it a completely separate named app
 * instance keeps it fully isolated: this auth/Firestore pair is never
 * touched by useAuth() or any other part of the app.
 */
interface GuestFirebaseClient {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

const GUEST_APP_NAME = "guest-chat";
let client: GuestFirebaseClient | null = null;

function getGuestClient(): GuestFirebaseClient {
  if (client) return client;

  if (typeof window === "undefined") {
    throw new Error("Guest Firebase client was accessed outside the browser.");
  }

  const result = readFirebaseClientEnv();
  if (!result.ok) {
    throw new Error(`Firebase client is not configured: ${result.error}`);
  }

  const existing = getApps().find((a) => a.name === GUEST_APP_NAME);
  const app = existing ?? initializeApp(result.env, GUEST_APP_NAME);
  const auth = getAuth(app);
  const db = getFirestore(app);

  client = { app, auth, db };
  return client;
}

export function getGuestFirebaseAuth(): Auth {
  return getGuestClient().auth;
}

export function getGuestFirebaseDb(): Firestore {
  return getGuestClient().db;
}
