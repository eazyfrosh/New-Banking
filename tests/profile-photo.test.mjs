import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import sharp from "sharp";

function load(file, dependencies = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, {
    exports, Buffer, File, Date, Request, Response, console,
    require: id => id === "server-only" ? {} : id === "sharp" ? sharp : dependencies[id],
  });
  return exports;
}
const photos = load("../lib/profile-photo.ts");
const png = await sharp({ create: { width: 500, height: 300, channels: 3, background: "#0d8be8" } }).withMetadata().png().toBuffer();

test("native upload decodes, crops, removes metadata and rejects spoofed images", async () => {
  const photo = await photos.prepareProfilePhoto(new File([png], "profile.png", { type: "image/png" }));
  const metadata = await sharp(Buffer.from(photo.photoURL.split(",")[1], "base64")).metadata();
  assert.equal(metadata.width, 256); assert.equal(metadata.height, 256); assert.equal(metadata.exif, undefined);
  await assert.rejects(photos.prepareProfilePhoto(new File(["<svg/>"], "fake.png", { type: "image/png" })));
  await assert.rejects(photos.prepareProfilePhoto(new File([Buffer.alloc(2 * 1024 * 1024 + 1)], "large.jpg", { type: "image/jpeg" })));
  assert.throws(() => photos.parseProfilePhoto({ photoURL: "https://example.test/image", photoUpdatedAt: new Date().toISOString() }));
});

function storeFixture() {
  const records = new Map([["users/a", { firstName: "Demo", role: "customer", transactionPin: "private" }], ["users/b", { firstName: "Other" }]]);
  let tail = Promise.resolve();
  const db = { collection: name => ({ doc: id => `${name}/${id}` }), runTransaction(fn) {
    const job = tail.then(() => fn({ get: async ref => ({ exists: records.has(ref), data: () => structuredClone(records.get(ref)) }), update: (ref, patch) => records.set(ref, { ...records.get(ref), ...patch }) }));
    tail = job.catch(() => {}); return job;
  } };
  return { records, ...load("../lib/actions/profile-photo-store.ts", { "@/lib/firebase/admin": { getAdminDb: () => db }, "@/lib/firebase/collections": { COLLECTIONS: { users: "users" } }, "@/lib/profile-photo": photos }) };
}

test("photo synchronization is isolated, preserves identity fields, and newest removals survive concurrent stale requests", async () => {
  const store = storeFixture();
  const photo = await photos.prepareProfilePhoto(new File([png], "profile.png", { type: "image/png" }));
  photo.photoUpdatedAt = "2026-12-01T00:00:00.000Z";
  await store.mergeProfilePhoto("a", photo);
  const removed = { photoURL: "", photoUpdatedAt: "2026-12-02T00:00:00.000Z" };
  await Promise.all([store.mergeProfilePhoto("a", removed), store.mergeProfilePhoto("a", photo)]);
  assert.equal(store.records.get("users/a").photoURL, ""); assert.equal(store.records.get("users/a").transactionPin, "private"); assert.equal(store.records.get("users/a").role, "customer");
  assert.equal(store.records.get("users/b").photoURL, undefined);
  assert.equal((await store.mergeProfilePhoto("a")).photoUpdatedAt, removed.photoUpdatedAt);
  await assert.rejects(store.mergeProfilePhoto("missing", photo));
});

test("native photo route verifies the token, ignores a supplied target UID and supports removal", async () => {
  const saved = [];
  const route = load("../app/api/profile/photo/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/actions/identity-rest": { verifyIdTokenRest: async token => { if (token !== "valid") throw Error("private auth error"); return { uid: "a" }; } },
    "@/lib/profile-photo": photos,
    "@/lib/actions/profile-photo-store": { mergeProfilePhoto: async (uid, photo) => { saved.push({ uid, photo }); return photo; } },
  });
  const form = () => { const body = new FormData(); body.set("file", new File([png], "profile.png", { type: "image/png" })); body.set("uid", "victim"); return body; };
  const req = token => new Request("http://localhost/api/profile/photo", { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body: form() });
  assert.equal((await route.POST(req())).status, 401); assert.equal((await route.POST(req("bad"))).status, 401); assert.equal(saved.length, 0);
  assert.equal((await route.POST(req("valid"))).status, 200); assert.equal(saved[0].uid, "a");
  assert.equal((await route.DELETE(new Request("http://localhost", { method: "DELETE", headers: { authorization: "Bearer valid" } }))).status, 200);
  assert.equal(saved[1].photo.photoURL, "");
});
