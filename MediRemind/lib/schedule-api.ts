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
  window_start: number | null;
  writes: number | null;
};
type Result<T> = PromiseLike<{
  data: T | null;
  error: { code?: string } | null;
}>;
// The slice of the Supabase query builder this module uses, so tests can
// substitute an in-memory store.
export type RecordsClient = {
  from(table: "records"): {
    select(columns: string): {
      eq(
        column: "owner",
        value: string,
      ): { maybeSingle(): Result<Partial<Snapshot>> };
    };
    insert(row: Snapshot & { owner: string }): Result<unknown>;
    update(values: Snapshot): {
      eq(
        column: "owner",
        value: string,
      ): {
        eq(
          column: "version",
          value: number,
        ): { select(columns: string): Result<{ version: number }[]> };
      };
    };
  };
};

export async function schedule(
  req: Request,
  db: RecordsClient | undefined,
  user: string | null,
) {
  if (!user) return reply(401);
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return reply(403);
  if (!db) return reply(503);
  try {
    const records = db.from("records");
    if (req.method === "GET") {
      const { data: row, error } = await records
        .select("version, body")
        .eq("owner", user)
        .maybeSingle();
      if (error) return reply(503);
      if (!row) return reply(200, { version: 0 });
      return reply(200, {
        version: row.version,
        data: JSON.parse(row.body as string),
      });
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
    if (!version) {
      const { error } = await records.insert({
        owner: user,
        version: 1,
        body,
        window_start: minute,
        writes: 1,
      });
      if (!error) return reply(200, { version: 1 });
      return reply(error.code === "23505" ? 409 : 503);
    }
    const { data: current, error: readError } = await records
      .select("version, window_start, writes")
      .eq("owner", user)
      .maybeSingle();
    if (readError) return reply(503);
    if (!current || current.version !== version) return reply(409);
    const sameWindow = current.window_start === minute;
    if (sameWindow && Number(current.writes) >= 60)
      return reply(
        429,
        {},
        { "Retry-After": String(60 - (Math.floor(Date.now() / 1000) % 60)) },
      );
    // The version match makes the write compare-and-set: a concurrent writer
    // bumps the version first, so this update then matches no rows.
    const { data: updated, error } = await records
      .update({
        version: version + 1,
        body,
        window_start: minute,
        writes: sameWindow ? Number(current.writes) + 1 : 1,
      })
      .eq("owner", user)
      .eq("version", version)
      .select("version");
    if (error) return reply(503);
    if (updated?.length === 1) return reply(200, { version: version + 1 });
    return reply(409);
  } catch {
    return reply(503);
  }
}
