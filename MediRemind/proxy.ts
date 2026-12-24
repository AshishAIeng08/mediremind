import { updateSession } from "@/lib/supabase/proxy";
import type { NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|font.woff2|ocr/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|gz|js|wasm)$).*)",
  ],
};
