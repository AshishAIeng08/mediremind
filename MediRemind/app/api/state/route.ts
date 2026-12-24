import { createClient } from "@/lib/supabase/server";
import { schedule } from "@/lib/schedule-api";

export const dynamic = "force-dynamic";

async function handle(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // The user-scoped client sends the session JWT, so row level security
  // restricts every query to the signed-in user's own row.
  return schedule(req, supabase as never, user?.id ?? null);
}

export const GET = handle;
export const POST = handle;
