import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAiClient, classifyAiError } from "@/lib/ai/provider";
import { aiOcrSchema, parseJsonBody } from "@/lib/validation";
import { buildOcrPrompt } from "@/lib/gemini/prompts";
import { db } from "@/lib/db";
import { photos } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { PHOTO_BUCKET } from "@/lib/supabase/photo-urls";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error: badRequest } = await parseJsonBody(request, aiOcrSchema);
  if (badRequest) return badRequest;
  const { photoId, provider } = data;

  let imageBase64 = data.imageBase64;
  let mimeType = data.mimeType;

  // 保存済みの写真は、クライアントに画像を往復させずサーバーが直接読む。
  // 以前はブラウザがダウンロードして base64 で送り直しており、
  // 通信量が約 2.3 倍かかっていた（base64 で約 4/3 に膨らむため）。
  if (photoId) {
    const [photo] = await db.select().from(photos)
      .where(and(eq(photos.id, photoId), eq(photos.userId, user.id)));
    if (!photo) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const { data: blob, error: downloadError } = await supabase.storage
      .from(PHOTO_BUCKET)
      .download(photo.storagePath);
    if (downloadError || !blob) {
      return NextResponse.json(
        { error: "api_error", message: "画像を読み込めませんでした。" },
        { status: 502 }
      );
    }
    imageBase64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
    mimeType = blob.type || mimeType;
  }

  if (!imageBase64) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    const client = getAiClient(provider);
    const extractedText = await client.visionOcr(imageBase64, mimeType ?? "image/jpeg", buildOcrPrompt());

    if (photoId) {
      await db.update(photos)
        .set({ extractedText })
        .where(and(eq(photos.id, photoId), eq(photos.userId, user.id)));
    }

    return NextResponse.json({ text: extractedText });
  } catch (e) {
    const { code, message } = classifyAiError(e);
    return NextResponse.json({ error: code, message }, { status: code === "quota_exceeded" ? 429 : 500 });
  }
}
