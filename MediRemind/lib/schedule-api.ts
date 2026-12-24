import { z } from "zod";

const LIMIT = 512 * 1024;
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const label = z
  .string()
  .max(160)
  .refine((s) => s.trim().length > 0);
const date = z.string().date();
const med = z
  .object({
    id,
    name: label,
    dose: label,
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    stock: z.number().int().min(0).max(999999),
    start: date,
    end: z.union([date, z.literal("")]),
    color: z.number().int().min(0).max(4),
    note: z.string().max(160),
  })
  .strict();
const schema = z
  .object({
    version: z.number().int().nonnegative().safe(),
    data: z
      .object({
        demo: z.number().int().min(0).max(4102444800000),
        name: label,
        carer: label,
        alerts: z.boolean(),
        testAlert: z.union([z.string().uuid(), z.literal("")]).optional(),
        grace: z.number().int().min(1).max(180),
        meds: z.array(med).max(300),
        logs: z.record(z.string().min(12).max(75), z.enum(["Taken", "Missed"])),
        seen: z.array(z.string().max(75)).max(12000),
        noDebit: z.array(z.string().max(75)).max(12000).optional(),
      })
      .strict()
      .refine((s) => {
        const ids = new Set(s.meds.map((m) => m.id));
        const valid = (key: string) =>
          key[10] === "/" &&
          ids.has(key.slice(11)) &&
          date.safeParse(key.slice(0, 10)).success;
        return (
          ids.size === s.meds.length &&
          Object.keys(s.logs).every(valid) &&
          s.seen.every((k) => Object.hasOwn(s.logs, k)) &&
          (s.noDebit || []).every((k) => s.logs[k] === "Taken")
        );
      }),
  })
  .strict();

function reply(
  status: number,
  body: unknown = {},
  extra: Record<string, string> = {},
) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Referrer-Policy": "no-referrer",
      ...extra,
    },
  });
}
async function parse(req: Request) {
  if (Number(req.headers.get("content-length")) > LIMIT) return null;
  const reader = req.body?.getReader();
  if (!reader) return undefined;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0,
    text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > LIMIT) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    const result = schema.safeParse(JSON.parse(text + decoder.decode()));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}
type Snapshot = {
  version: number;
  body: string;
  owner: string | null;
  window_start: number | null;
  writes: number | null;
};
export async function schedule(
  req: Request,
  db: D1Database | undefined,
  user: string | null,
) {
  if (!user) return reply(401);
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return reply(403);
  if (!db) return reply(503);
  try {
    if (req.method === "GET") {
      let row = await db
        .prepare("SELECT * FROM records WHERE id=1")
        .first<Snapshot>();
      if (!row) return reply(200, { version: 0 });
      // One-time adoption of the original single-household record on this owner-only site.
      if (row.owner === null) {
        await db
          .prepare("UPDATE records SET owner=? WHERE id=1 AND owner IS NULL")
          .bind(user)
          .run();
        row = await db
          .prepare("SELECT * FROM records WHERE id=1 AND owner=?")
          .bind(user)
          .first<Snapshot>();
      }
      if (!row || row.owner !== user) return reply(403);
      return reply(200, { version: row.version, data: JSON.parse(row.body) });
    }
    if (req.method !== "POST") return reply(405, {}, { Allow: "GET, POST" });
    const origin = req.headers.get("origin");
    if (
      req.headers.get("x-medi") !== "1" ||
      !origin ||
      origin !== new URL(req.url).origin
    )
      return reply(403);
    if (
      req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json"
    )
      return reply(415);
    const input = await parse(req);
    if (input === null) return reply(413);
    if (!input) return reply(400);
    const { version, data } = input,
      body = JSON.stringify(data),
      minute = Math.floor(Date.now() / 60000);
    const result = await (
      version
        ? db
            .prepare(
              `UPDATE records SET body=?, version=version+1,
     writes=CASE WHEN window_start=? THEN writes+1 ELSE 1 END, window_start=?
     WHERE id=1 AND version=? AND owner=? AND (window_start IS NOT ? OR writes<60)`,
            )
            .bind(body, minute, minute, version, user, minute)
        : db
            .prepare(
              "INSERT OR IGNORE INTO records (id,version,body,owner,window_start,writes) VALUES (1,1,?,?,?,1)",
            )
            .bind(body, user, minute)
    ).run();
    if (result.meta.changes === 1) return reply(200, { version: version + 1 });
    const found = await db
      .prepare("SELECT owner,window_start,writes FROM records WHERE id=1")
      .first<Snapshot>();
    if (found && found.owner !== user) return reply(403);
    if (found?.window_start === minute && Number(found.writes) >= 60)
      return reply(
        429,
        {},
        { "Retry-After": String(60 - (Math.floor(Date.now() / 1000) % 60)) },
      );
    return reply(409);
  } catch {
    return reply(503);
  }
}
