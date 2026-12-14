import { NextResponse } from "next/server";
import { verifyIdTokenRest } from "@/lib/actions/identity-rest";
import { prepareProfilePhoto } from "@/lib/profile-photo";
import { mergeProfilePhoto } from "@/lib/actions/profile-photo-store";

export const runtime = "nodejs";

async function save(request: Request, remove: boolean) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  let uid: string;
  try { uid = (await verifyIdTokenRest(token)).uid; }
  catch { return NextResponse.json({ error: "Please sign in again to change your picture." }, { status: 401 }); }
  if (Number(request.headers.get("content-length")) > 2 * 1024 * 1024 + 16_384) return NextResponse.json({ error: "Choose a picture of 2 MB or smaller." }, { status: 413 });
  let photo;
  try {
    if (remove) photo = { photoURL: "", photoUpdatedAt: new Date().toISOString() };
    else {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return NextResponse.json({ error: "Choose a picture to upload." }, { status: 400 });
      photo = await prepareProfilePhoto(file);
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Choose a valid picture." }, { status: 400 });
  }
  try {
    const result = await mergeProfilePhoto(uid, photo);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Your picture could not be saved. Please try again." }, { status: 500 }); }
}

export async function POST(request: Request) { return save(request, false); }
export async function DELETE(request: Request) { return save(request, true); }
