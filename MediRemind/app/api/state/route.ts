import { env } from "cloudflare:workers";
import { schedule } from "../../../lib/schedule-api";
import { getChatGPTUser } from "../../chatgpt-auth";
export const dynamic = "force-dynamic";
async function handle(req: Request) {
  const user = await getChatGPTUser();
  const owner =
    user?.userId ?? (import.meta.env.DEV ? "local-fictional-preview" : null);
  return schedule(req, env.DB, owner);
}
export const GET = handle;
export const POST = handle;
