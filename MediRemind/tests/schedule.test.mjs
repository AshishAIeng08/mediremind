import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule } from "../lib/schedule-api.ts";
import {
  seed,
  recordDose,
  key,
  day,
  stats,
  overdue,
  active,
  shift,
} from "../lib/doses.mjs";
const origin = "https://example.test";
const headers = { "Content-Type": "application/json", "x-medi": "1", origin };
// In-memory stand-in for the Supabase "records" table, keyed by owner.
function fakeRecords() {
  const rows = new Map();
  const db = {
    from: () => ({
      select: () => ({
        eq: (_c, owner) => ({
          maybeSingle: async () => ({ data: rows.get(owner) ?? null, error: null }),
        }),
      }),
      insert: async (row) => {
        if (rows.has(row.owner)) return { data: null, error: { code: "23505" } };
        rows.set(row.owner, { ...row });
        return { data: null, error: null };
      },
      update: (values) => ({
        eq: (_c, owner) => ({
          eq: (_v, version) => ({
            select: async () => {
              const row = rows.get(owner);
              if (!row || row.version !== version) return { data: [], error: null };
              rows.set(owner, { ...row, ...values });
              return { data: [{ version: values.version }], error: null };
            },
          }),
        }),
      }),
    }),
  };
  return { db, rows };
}
test("Schedule API with an in-memory records table", async (t) => {
  const { db, rows } = fakeRecords();
  const data = seed();
  rows.set("owner", {
    owner: "owner",
    version: 8,
    body: JSON.stringify(data),
    window_start: 0,
    writes: 0,
  });
  const call = (body, user = "owner", extra = {}) =>
    schedule(
      new Request(origin + "/api/state", {
        method: body === undefined ? "GET" : "POST",
        headers: { ...headers, ...extra },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      db,
      user,
    );
  const get = async () => await (await call()).json();
  const write = (version, data) => call({ version, data });
  await t.test("Missing identity denied", async () => {
    assert.equal((await call(undefined, null)).status, 401);
    assert.equal((await call({ version: 8, data }, null)).status, 401);
  });
  await t.test("Existing schedule, history and version preserved", async () => {
    const res = await call();
    assert.match(res.headers.get("cache-control"), /no-store/);
    assert.deepEqual(await res.json(), { version: 8, data });
  });
  await t.test("Different identity only sees its own record", async () => {
    assert.deepEqual(await (await call(undefined, "other")).json(), { version: 0 });
    assert.equal((await call({ version: 8, data }, "other")).status, 409);
    assert.equal(rows.get("owner").version, 8);
  });
  await t.test(
    "Invalid origin, missing request marker and invalid media rejected",
    async () => {
      for (const [extra, code] of [
        [{ origin: "https://different.test" }, 403],
        [{ "x-medi": "" }, 403],
        [{ "content-type": "text/plain" }, 415],
      ])
        assert.equal(
          (await call({ version: 8, data }, "owner", extra)).status,
          code,
        );
    },
  );
  await t.test(
    "Malformed, oversized, duplicate and inconsistent records rejected",
    async () => {
      assert.equal((await call("invalid")).status, 400);
      assert.equal((await call("a".repeat(530000))).status, 413);
      for (const patch of [
        { name: " " },
        { grace: 0 },
        { meds: [...data.meds, data.meds[0]] },
        { meds: [{ ...data.meds[0], stock: -1 }] },
        { meds: [{ ...data.meds[0], start: "2026-02-31" }] },
        { logs: { bad: "Taken" } },
        { seen: ["unknown"] },
      ]) {
        assert.equal((await write(8, { ...data, ...patch })).status, 400);
      }
      assert.equal((await get()).version, 8);
    },
  );
  await t.test("Fresh setup and duplicate initialization", async () => {
    rows.clear();
    assert.deepEqual(await get(), { version: 0 });
    assert.equal((await write(0, data)).status, 200);
    assert.equal((await write(0, data)).status, 409);
  });
  async function store(next) {
    const { version } = await get();
    assert.equal((await write(version, next)).status, 200);
    assert.deepEqual(await get(), { version: version + 1, data: next });
  }
  await t.test(
    "Medication addition, editing, refill, stop and reminder settings",
    async () => {
      const next = structuredClone(data),
        m = {
          ...next.meds[0],
          id: crypto.randomUUID(),
          start: day(new Date()),
        };
      next.meds.push(m);
      await store(next);
      m.name = "Example";
      m.time = "21:00";
      next.grace = 15;
      next.alerts = false;
      await store(next);
      m.stock += 10;
      await store(next);
      m.end = day(new Date());
      await store(next);
      assert.equal(active(next, new Date()).length, 4);
      await store(data);
    },
  );
  await t.test(
    "Automatic overdue threshold, caregiver feed, acknowledgment, correction, analytics",
    async () => {
      const d = new Date(data.demo),
        m = data.meds[2],
        k = key(m, d);
      d.setHours(14, 29, 59, 999);
      assert.deepEqual(overdue(data, d), []);
      d.setTime(+d + 1);
      assert.deepEqual(overdue(data, d), [k]);
      let x = recordDose(data, m, d, "Missed");
      await store(x);
      assert.equal(stats(x, d).miss, 1);
      assert.ok(!x.seen.includes(k));
      x.seen.push(k);
      await store(x);
      x = recordDose(x, m, d, "Taken");
      await store(x);
      assert.equal(x.meds[2].stock, 25);
      assert.deepEqual(stats(x, d), { n: 4, t: 3, miss: 0 });
      assert.deepEqual(overdue(x, d), []);
      x = recordDose(x, x.meds[2], d, null);
      await store(x);
      assert.equal(x.meds[2].stock, 26);
      await store({ ...x, testAlert: crypto.randomUUID() });
      await store({ ...x, testAlert: "" });
    },
  );
  await t.test("No phantom stock after a zero-stock correction", async () => {
    let x = structuredClone(data);
    x.meds[2].stock = 0;
    for (const value of ["Taken", "Taken", "Missed"]) {
      x = recordDose(x, x.meds[2], new Date(data.demo), value);
      await store(x);
      assert.equal(x.meds[2].stock, 0);
    }
  });
  await t.test("Concurrent updates, reset, and write limit", async () => {
    const { version } = await get();
    const results = await Promise.all([
      write(version, data),
      write(version, { ...data, name: "Other" }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    await store({ ...data, demo: 0, logs: {}, meds: [], seen: [] });
    Object.assign(rows.get("owner"), {
      writes: 60,
      window_start: Math.floor(Date.now() / 60000),
    });
    assert.equal((await write((await get()).version, data)).status, 429);
  });
});
