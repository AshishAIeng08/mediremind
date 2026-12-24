"use client";
import { useState as state, useEffect as effect, useRef as ref } from "react";
import { SignOutButton } from "@/components/sign-out-button";
import {
  LayoutGrid,
  Pill,
  ChartColumn,
  Users,
  Settings,
  Bell,
  Plus,
  ChevronLeft,
  ChevronRight,
  Check,
  Clock3,
  X,
  ScanLine,
  Volume2,
  Mic,
  Sun,
  CalendarDays,
  Flame,
  HeartPulse,
  Sparkles,
  PackageOpen,
  ChevronDown,
  Send,
  Ellipsis,
  MessageCircleHeart,
  Tablet,
  ShieldCheck,
  AlarmClock,
} from "lucide-react";
import {
  pad,
  day,
  shift,
  stamp,
  fmt,
  key,
  active,
  status,
  seed,
  stats,
  overdue,
  recordDose,
} from "../lib/doses.mjs";
const nav = [
  ["Overview", LayoutGrid],
  ["Medications", Pill],
  ["Adherence", ChartColumn],
  ["Caregivers", Users],
  ["Assistant", Sparkles],
  ["Settings", Settings],
];
function Icon({ m }) {
  return (
    <span className={"drug drug" + m.color}>
      <i />
    </span>
  );
}
function speak(t) {
  if (window.speechSynthesis) {
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(t));
  } else alert("Speech playback unavailable on this browser.");
}
export default function App() {
  const scanId = ref(0);
  const [s, set] = state(null),
    [now, tick] = state(new Date()),
    [page, go] = state(0),
    [offset, select] = state(0),
    [modal, open] = state(""),
    [med, pick] = state(null),
    [msg, toast] = state(""),
    [draft, edit] = state({}),
    [ocr, scan] = state(""),
    [q, ask] = state(""),
    [answers, chat] = state([]),
    [err, fail] = state(""),
    [period, range] = state(7);
  const channel = ref(null),
    retry = ref(null),
    current = ref(null),
    busy = ref(false),
    timer = ref(),
    sent = ref(new Set());
  const flash = (t) => {
    toast(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => toast(""), 3700);
  };
  function sync(r) {
    const d = r.data.demo ? new Date(r.data.demo) : new Date();
    if (r.data.demo) {
      d.setHours(13, 55, 0, 0);
      d.setTime(d.getTime() + Math.min(3600000, Date.now() - r.data.demo));
    }
    tick(d);
    current.current = r;
    set(r.data);
    fail("");
  }
  function lock() {
    current.current = null;
    set(null);
    open("");
    pick(null);
    edit({});
    scan("");
    chat([]);
    ask("");
    toast("");
    scanId.current++;
    fail("Your session has ended. Redirecting to sign in…");
    location.assign("/auth/login");
  }
  async function save(
    data,
    message,
    version = s === current.current?.data ? current.current.version : -1,
  ) {
    if (version < 0) {
      flash("Schedule updated. Review and try again.");
      return false;
    }
    if (busy.current) {
      if (message) flash("Saving another update. Try again in a moment.");
      return;
    }
    busy.current = true;
    try {
      const res = await fetch("/api/state", {
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json", "x-medi": "1" },
        body: JSON.stringify({ version, data }),
      });
      if (res.status === 401 || res.redirected) {
        lock();
        return false;
      }
      if (res.status === 413)
        throw Error("Schedule is too large. Changes were not saved.");
      if (res.status === 400)
        throw Error(
          "Check the medication fields and dates. Changes were not saved.",
        );
      if (res.status === 429)
        throw Error("Too many saves. Please wait one minute.");
      if (!res.ok)
        throw Error(
          res.status === 409
            ? "Schedule changed. Review and try again."
            : "Could not save. Check your connection or entries.",
        );
      sync({ ...(await res.json()), data });
      try {
        channel.current?.postMessage(current.current.version);
      } catch {}
      try {
        localStorage.setItem(
          "mediremind-version",
          String(current.current.version),
        );
      } catch {}
      if (message) {
        open("");
        flash(message);
      }
      return true;
    } catch (e) {
      fail(e.message);
      flash(e.message);
    } finally {
      busy.current = false;
    }
  }
  effect(() => {
    let stopped = false;
    go(
      Math.max(
        0,
        nav.findIndex(
          ([name]) =>
            (location.hash.slice(1) ||
              new URLSearchParams(location.search).get("view")) === name,
        ),
      ),
    );
    async function refresh() {
      if (busy.current || stopped) return;
      try {
        const res = await fetch("/api/state?sync=" + Date.now(), {
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        });
        if (stopped || busy.current) return;
        if ([401, 403].includes(res.status) || res.redirected) {
          lock();
          return;
        }
        if (!res.ok) throw Error("Sync failed");
        const r = await res.json();
        if (!Number.isInteger(r.version)) throw Error("Invalid response");
        if (stopped || busy.current) return;
        if (!r.version && !current.current) {
          await save(seed(), null, 0);
          return;
        }
        if (r.version > (current.current?.version || 0)) sync(r);
        const data = current.current.data,
          d = data.demo ? new Date(data.demo) : new Date();
        if (data.demo) {
          d.setHours(13, 55, 0, 0);
          d.setTime(d.getTime() + Math.min(3600000, Date.now() - data.demo));
        }
        tick(d);
        fail("");
        const late = overdue(data, d);
        if (late.length) {
          await save(
            {
              ...data,
              logs: {
                ...data.logs,
                ...Object.fromEntries(late.map((k) => [k, "Missed"])),
              },
            },
            null,
            current.current.version,
          );
          return;
        }
        const due = active(data, d).filter(
          (m) =>
            !data.logs[key(m, d)] &&
            m.time <= pad(d.getHours()) + ":" + pad(d.getMinutes()),
        );
        for (const m of due)
          if (!sent.current.has(key(m, d))) {
            sent.current.add(key(m, d));
            flash("Reminder · " + m.name + " at " + fmt(m.time));
            if (
              window.Notification?.permission === "granted" &&
              localStorage.remind === "yes"
            )
              try {
                new Notification("MediRemind", {
                  body: "A scheduled dose is due. Review your schedule.",
                });
              } catch {}
          }
      } catch {
        fail("Connection interrupted. Retrying…");
      }
    }
    retry.current = refresh;
    const onStorage = (e) => {
      if (e.key === "mediremind-version") refresh();
    };
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    try {
      channel.current = new BroadcastChannel("mediremind-state");
      channel.current.onmessage = refresh;
    } catch {}
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", onVisible);
    refresh();
    const id = setInterval(refresh, 2500);
    return () => {
      stopped = true;
      clearInterval(id);
      channel.current?.close();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  effect(() => {
    const close = (e) => {
      if (e.key === "Escape") open("");
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  const count = s?.alerts
    ? Object.keys(s.logs).filter(
        (k) => s.logs[k] === "Missed" && !s.seen.includes(k),
      ).length + Number(!!s.testAlert)
    : 0;
  effect(() => {
    document.title =
      (count ? "(" + count + ") Caregiver alerts · " : "") + "MediRemind";
  }, [count]);
  if (!s)
    return (
      <center style={{ padding: "20vh" }}>
        {err || "Loading MediRemind…"}
        {err && (
          <button className="primary" onClick={() => location.reload()}>
            Reload
          </button>
        )}
      </center>
    );
  const today = day(now),
    d = shift(now, offset),
    date = day(d),
    clock = pad(now.getHours()) + ":" + pad(now.getMinutes());
  const planned = s.meds.filter((m) => !m.end),
    a = active(s, d),
    all = active(s, now),
    low = all.filter((m) => m.stock <= 7).sort((a, b) => a.stock - b.stock),
    pending = all.filter((m) => !s.logs[key(m, now)]);
  const total = stats(s, now),
    pct = total.n ? Math.round((total.t / total.n) * 100) : 0;
  const misses = Object.keys(s.logs)
      .filter((k) => s.logs[k] === "Missed")
      .sort()
      .reverse(),
    unread = misses.filter((k) => !s.seen.includes(k));
  const newest = s.meds.find((m) => m.id === unread[0]?.split("/")[1]);
  const week = Array.from({ length: period }, (_, i) =>
      shift(now, i - period + 1),
    ),
    rows = week.map((v) => stats(s, v)),
    sum = (f) => rows.reduce((n, r) => n + r[f], 0),
    logged = sum("t") + sum("miss");
  let streak = 0;
  for (let i = total.n && total.n === total.t ? 0 : 1; i < 3650; i++) {
    const v = stats(s, shift(now, -i));
    if (!v.n || v.t !== v.n) break;
    streak++;
  }
  const navigate = (i) => {
    go(i);
    select(0);
    open("");
    range(7);
    history.replaceState(null, "", location.pathname + "#" + nav[i][0]);
    window.scrollTo(0, 0);
  };
  function form(m) {
    scanId.current++;
    edit(
      m || {
        name: "",
        dose: "",
        note: "",
        stock: 30,
        time: "08:00",
        color: s.meds.length % 5,
      },
    );
    scan("");
    open("form");
  }
  function log(m, value) {
    save(
      recordDose(s, m, d, value),
      value === "Missed"
        ? s.alerts
          ? "Missed dose saved in the caregiver feed"
          : "Dose saved. Caregiver alerts are off in Settings."
        : value
          ? "Dose marked as " + value.toLowerCase()
          : "Entry cleared",
    );
  }
  function example() {
    const c = document.createElement("canvas");
    c.width = 760;
    c.height = 180;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 760, 180);
    ctx.fillStyle = "black";
    ctx.font = "bold 60px Arial";
    ctx.fillText("ExampleMed 100 mg", 40, 110);
    read(c);
  }
  async function read(file) {
    if (!file) return;
    if (
      file instanceof File &&
      (!["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size > 8 * 1024 * 1024)
    ) {
      scan("Choose a JPEG, PNG or WebP image up to 8 MB.");
      return;
    }
    const job = ++scanId.current;
    const watchdog = setTimeout(() => {
      if (scanId.current === job) {
        scanId.current++;
        scan("Scan timed out. Please enter the label manually.");
        worker?.terminate();
      }
    }, 45000);
    scan("Reading image on this device…");
    let worker;
    try {
      if (!window.Tesseract)
        await new Promise((resolve, reject) => {
          const el = document.createElement("script");
          el.src = "/ocr/tesseract.min.js";
          el.onload = resolve;
          el.onerror = reject;
          document.head.append(el);
        });
      worker = await window.Tesseract.createWorker("eng", 1, {
        workerPath: location.origin + "/ocr/worker.min.js",
        corePath: location.origin + "/ocr/tesseract-core-lstm.wasm.js",
        langPath: location.origin + "/ocr",
        workerBlobURL: false,
      });
      if (job !== scanId.current) return;
      const {
        data: { text },
      } = await worker.recognize(file);
      if (job !== scanId.current) return;
      const parts = text.match(
        /([a-z][a-z -]{1,38})\s*(\d+(?:\.\d+)?\s*(?:mcg|mg|ml|iu|g)\b)/i,
      );
      if (parts) edit((v) => ({ ...v, name: parts[1].trim(), dose: parts[2] }));
      scan(
        (text.trim() || "No text detected.") +
          " • Verify all fields against your prescription.",
      );
    } catch {
      if (job === scanId.current)
        scan("Unable to read this image. Enter the details manually.");
    } finally {
      clearTimeout(watchdog);
      worker?.terminate();
    }
  }
  function answer(input) {
    const t = input.trim();
    if (!t) return;
    let reply =
      "I can summarize your schedule, refill needs and missed entries. For food, interactions, or dosing advice, check the prescription and consult your pharmacist or doctor.";
    if (
      /food|with|should|safe|can i|side effect|double|how much|eat|advice|interact/i.test(
        t,
      )
    )
      reply =
        "I can’t verify medical instructions. Check your prescription label and ask your pharmacist or doctor before making changes.";
    else if (/refill|stock|left/i.test(t))
      reply =
        low.map((m) => m.name + ": " + m.stock + " doses left").join(". ") ||
        "No tracked supply is low.";
    else if (/miss|adherence/i.test(t))
      reply =
        "There are " +
        sum("miss") +
        " missed entries in the last " +
        period +
        " days.";
    else if (/next|today|schedule|due/i.test(t))
      reply =
        pending.map((m) => m.name + " • " + fmt(m.time)).join(", ") ||
        "No pending entries today.";
    chat([...answers, [t, reply]]);
    ask("");
  }
  function listen() {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec)
      return flash(
        "Speech recognition unavailable. Please type your question.",
      );
    const rec = new Rec();
    rec.onresult = (e) => answer(e.results[0][0].transcript);
    rec.onerror = () => flash("Microphone unavailable. Try typing.");
    rec.start();
    flash("Listening…");
  }
  const chart = (
    <section>
      <div className="between">
        <h2>{page === 2 ? "Adherence history" : "Weekly adherence"}</h2>
        {page === 2 ? (
          <select value={period} onChange={(e) => range(+e.target.value)}>
            <option value="7">7 days</option>
            <option value="14">14 days</option>
            <option value="30">30 days</option>
          </select>
        ) : (
          <button className="link" onClick={() => navigate(2)}>
            Details
          </button>
        )}
      </div>
      <div className="score">
        {logged ? Math.round((sum("t") / logged) * 100) + "%" : "—"}{" "}
        <small>of logged doses taken</small>
      </div>
      <div className="chart">
        {rows.map((r, i) => (
          <button
            key={i}
            title={day(week[i]) + " · " + r.t + "/" + r.n + " taken"}
            onClick={() => {
              navigate(0);
              select(i - period + 1);
            }}
          >
            <div>
              <i style={{ height: (r.n ? r.t / r.n : 0) * 100 + "%" }} />
            </div>
            {period === 7
              ? stamp(week[i], { weekday: "short" })
              : period === 14 || i % 5 === 0
                ? week[i].getDate()
                : " "}
          </button>
        ))}
      </div>
    </section>
  );
  const refill = (m) => {
    pick(m);
    open("refill");
  };
  const supplies = (
    <section>
      <div className="between">
        <h2>Refill reminders</h2>
        <span className="counter">{low.length}</span>
      </div>
      {low.map((m) => (
        <article key={m.id}>
          <Icon m={m} />
          <div className="grow">
            <b>{m.name}</b>
            <small className="orange">{m.stock} doses left</small>
          </div>
          <button className="soft" onClick={() => refill(m)}>
            Refill
          </button>
        </article>
      ))}
      {!low.length && <p>No low supplies.</p>}
    </section>
  );
  const alerts = (
    <>
      {[...unread, ...misses.filter((k) => s.seen.includes(k))].map((k) => {
        const m = s.meds.find((v) => v.id === k.split("/")[1]);
        return (
          <article key={k} className={s.seen.includes(k) ? "" : "fresh"}>
            <AlarmClock color="#db6954" />
            <div className="grow">
              <b>
                {m?.name} · Missed {s.seen.includes(k) ? "" : "· New"}
              </b>
              <small>
                {k.split("/")[0]} · {m && fmt(m.time)}
              </small>
            </div>
            {!s.seen.includes(k) && (
              <button
                className="soft"
                onClick={() =>
                  save({ ...s, seen: [...s.seen, k] }, "Alert acknowledged")
                }
              >
                Acknowledge
              </button>
            )}
          </article>
        );
      })}
      {!misses.length && <p>No missed doses.</p>}
    </>
  );
  return (
    <>
      <aside>
        <div className="brand">
          <span>
            <HeartPulse size={28} />
          </span>
          MediRemind
        </div>
        <nav>
          {nav.map(([name, I], i) => (
            <button
              key={i}
              className={page === i ? "on" : ""}
              onClick={() => navigate(i)}
            >
              <I />
              {name}
              {i === 3 && s.alerts && !!count && <em>{count}</em>}
            </button>
          ))}
        </nav>
        <div className="foot">
          <button className="demo" onClick={() => navigate(5)}>
            <Clock3 />
            {s.demo ? "Demo mode" : "Device time"} · {fmt(clock)}
          </button>
          <SignOutButton />
          <button className="profile" onClick={() => navigate(5)}>
            <span className="portrait" aria-hidden="true" />
            <div>
              <b>{s.name}</b>
              <small>Patient</small>
            </div>
            <ChevronDown size={16} />
          </button>
        </div>
      </aside>
      <main>
        <div className="mobile">
          <button onClick={() => navigate(0)}>
            <HeartPulse />
            MediRemind
          </button>
          <button onClick={() => navigate(5)}>
            <Settings />
            {s.demo ? "Demo" : ""}
          </button>
        </div>
        <header>
          {(page === 0 || page === 3) && (
            <span
              className={page === 3 ? "portrait caregiver" : "portrait"}
              aria-hidden="true"
            />
          )}
          <div className="grow">
            <h1>
              {page ? nav[page][0] : "Hello, " + s.name.split(" ")[0] + "!"}{" "}
              {!page && <span>👋</span>}
            </h1>
            <p>
              {stamp(now, {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </p>
          </div>
          <button
            aria-label="Notifications"
            className="bell"
            onClick={() => open("notifications")}
          >
            <Bell />
            {low.length + count > 0 && <i />}
          </button>
          <button
            aria-label="Add medication"
            className="primary"
            onClick={() => form()}
          >
            <Plus />
            Add medication
          </button>
        </header>
        {err && <p role="alert">{err}</p>}
        {count > 0 && (
          <section className="warning" role="alert">
            <Bell />
            <div className="grow">
              <b>
                {page === 3 ? "Caregiver alerts" : "Caregiver feed"} · {count}{" "}
                new
              </b>
              {s.testAlert && (
                <p>Test alert · Simulated missed dose. No records changed.</p>
              )}
              {!!unread.length && (
                <p>
                  {s.name} · {newest?.name} missed · {unread[0].split("/")[0]}{" "}
                  {newest && fmt(newest.time)}
                </p>
              )}
            </div>
            {page !== 3 ? (
              <button className="soft" onClick={() => navigate(3)}>
                View alerts
              </button>
            ) : s.testAlert ? (
              <button
                className="soft"
                onClick={() =>
                  save({ ...s, testAlert: "" }, "Test alert cleared")
                }
              >
                Dismiss test
              </button>
            ) : null}
          </section>
        )}
        {!s.alerts && page === 0 && (
          <p>
            Caregiver alerts are off.{" "}
            <button className="link" onClick={() => navigate(5)}>
              Manage alerts
            </button>
          </p>
        )}
        {page === 0 && s.demo !== 0 && s.alerts && (
          <button
            className="link trial"
            onClick={() =>
              save(
                { ...s, testAlert: crypto.randomUUID() },
                "Test saved to the caregiver feed",
              )
            }
          >
            {" "}
            <Bell /> Test caregiver alert
          </button>
        )}
        {!page && (
          <>
            <div className="hero">
              <div
                className="ring"
                style={{
                  background: "conic-gradient(white " + pct + "%,#ffffff38 0)",
                }}
              >
                <b>{pct}%</b>
              </div>
              <div>
                <h3>Today’s progress</h3>
                <h4>
                  {total.t} of {total.n} doses taken
                </h4>
                <button onClick={() => navigate(2)}>
                  <Flame size={17} fill="#ffbd5d" color="#ffd998" />
                  {streak} day streak
                </button>
              </div>
            </div>
            <div className="columns">
              <section className="schedule">
                <div className="between">
                  <h2>
                    {!offset
                      ? "Today’s schedule"
                      : stamp(d, { month: "short", day: "numeric" }) +
                        " schedule"}
                  </h2>
                  <div className="flex">
                    <button
                      aria-label="Read schedule"
                      onClick={() =>
                        speak(
                          a
                            .map(
                              (m) =>
                                m.name +
                                " " +
                                fmt(m.time) +
                                " " +
                                status(s, m, d),
                            )
                            .join(". ") || "Empty schedule",
                        )
                      }
                    >
                      <Volume2 size={19} />
                    </button>
                    <button
                      aria-label="Previous week"
                      onClick={() => select(offset - 7)}
                    >
                      <ChevronLeft />
                    </button>
                    <button
                      aria-label="Next week"
                      onClick={() => select(offset + 7)}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                </div>
                <div className="week">
                  {Array.from({ length: 7 }, (_, i) => {
                    const diff = i - ((d.getDay() + 6) % 7),
                      v = shift(d, diff);
                    return (
                      <button
                        className={
                          !diff ? "selected" : day(v) === today ? "today" : ""
                        }
                        key={i}
                        onClick={() => select(offset + diff)}
                      >
                        {stamp(v, { weekday: "short" })}
                        <b>{v.getDate()}</b>
                      </button>
                    );
                  })}
                </div>
                {offset !== 0 && (
                  <button className="link" onClick={() => select(0)}>
                    Back to today
                  </button>
                )}
                {a.map((m) => {
                  const st = status(s, m, d),
                    due = st === "Upcoming" && !offset && m.time <= clock;
                  return (
                    <article key={m.id}>
                      <Icon m={m} />
                      <button
                        className="grow drugname"
                        onClick={() => {
                          pick(m);
                          open("dose");
                        }}
                      >
                        <b>
                          {m.name} <span>{m.dose}</span>
                        </b>
                        <small>
                          <Clock3 size={14} />
                          {fmt(m.time)} {m.note && " · " + m.note}
                        </small>
                      </button>
                      <button
                        className={"status " + st}
                        onClick={() => {
                          pick(m);
                          open("dose");
                        }}
                      >
                        {st === "Taken" ? (
                          <Check size={16} />
                        ) : (
                          <Clock3 size={15} />
                        )}
                        {due ? "Due now" : st}
                      </button>
                      <button
                        aria-label={"Manage " + m.name}
                        onClick={() => {
                          pick(m);
                          open("dose");
                        }}
                      >
                        <Ellipsis />
                      </button>
                    </article>
                  );
                })}
                {!a.length && <p>No medications scheduled for this day.</p>}
              </section>
              <div className="stack">
                {chart}
                {supplies}
              </div>
            </div>
          </>
        )}
        {page === 1 && (
          <section>
            <h2>Daily medications</h2>
            {planned.map((m) => (
              <article key={m.id}>
                <Icon m={m} />
                <div className="grow">
                  <b>
                    {m.name} · {m.dose}
                  </b>
                  <small>
                    {m.start > today ? "Starts " + m.start + " · " : ""}
                    {fmt(m.time)} · {m.stock} doses left ·{" "}
                    {m.stock
                      ? "Supply through " +
                        day(
                          shift(
                            m.start > today
                              ? new Date(m.start + "T12:00")
                              : now,
                            m.stock - 1 + Number(status(s, m, now) === "Taken"),
                          ),
                        )
                      : "Out of stock"}
                  </small>
                </div>
                <button className="soft" onClick={() => refill(m)}>
                  Refill
                </button>
                <button className="link" onClick={() => form(m)}>
                  Edit
                </button>
              </article>
            ))}
            {!planned.length && (
              <p>Add your first medication to start tracking.</p>
            )}
          </section>
        )}
        {page === 2 && (
          <div className="stack">
            {chart}
            <section>
              <h2>Last {period} days</h2>
              <p>
                {sum("t")} taken · {sum("miss")} missed · {streak} consecutive
                completed days
              </p>
              {week
                .slice()
                .reverse()
                .map((v) => {
                  const r = stats(s, v);
                  return (
                    <article key={day(v)}>
                      <b className="grow">
                        {stamp(v, {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        })}
                      </b>
                      {r.t} of {r.n} taken · {r.miss} missed
                    </article>
                  );
                })}
            </section>
          </div>
        )}
        {page === 3 && (
          <div className="stack">
            <section>
              <h2>{s.carer} · Caregiver view</h2>
              <p>
                {s.name} has recorded {total.t} of {total.n} doses today. This
                private demo uses the same signed-in account in both tabs. New
                missed doses appear here. No SMS or email is sent.
              </p>
              <div className="flex wrap">
                <a
                  href="/?view=Caregivers#Caregivers"
                  target="_blank"
                  rel="noopener"
                  className="primary"
                >
                  Open in new tab
                </a>
                <button className="soft" onClick={() => navigate(5)}>
                  Manage alerts
                </button>
                <button className="link" onClick={() => retry.current?.()}>
                  Refresh feed
                </button>
              </div>
            </section>
            <section>
              <h2>Missed dose alerts</h2>
              {s.alerts ? (
                alerts
              ) : (
                <>
                  <p>Caregiver alerts are off.</p>
                  <button
                    className="primary"
                    onClick={() =>
                      save({ ...s, alerts: true }, "Caregiver feed enabled")
                    }
                  >
                    Enable caregiver alerts
                  </button>
                </>
              )}
            </section>
          </div>
        )}
        {page === 4 && (
          <section>
            <h2>Schedule assistant</h2>
            <p>
              Ask about your records by voice or text. This rule-based assistant
              cannot give medical advice. Consult your doctor or pharmacist.
            </p>
            <div className="flex wrap">
              {[
                "What’s next today?",
                "Any refills due?",
                "Any missed doses?",
              ].map((t) => (
                <button key={t} className="soft" onClick={() => answer(t)}>
                  {t}
                </button>
              ))}
            </div>
            {answers.map(([t, r], i) => (
              <article key={i}>
                <div className="grow">
                  <b>{t}</b>
                  <p>{r}</p>
                </div>
                <button aria-label="Listen" onClick={() => speak(r)}>
                  <Volume2 />
                </button>
              </article>
            ))}
            <form
              className="flex"
              onSubmit={(e) => {
                e.preventDefault();
                answer(q);
              }}
            >
              <input
                placeholder="Ask about your schedule"
                value={q}
                onChange={(e) => ask(e.target.value)}
              />
              <button type="button" aria-label="Speak" onClick={listen}>
                <Mic />
              </button>
              <button aria-label="Send" className="primary">
                <Send />
              </button>
            </form>
            <small>Voice input may use your browser’s speech service.</small>
          </section>
        )}
        {page === 5 && (
          <div className="stack">
            <section>
              <h2>Profile & reminders</h2>
              <p>
                Use fictional data only. Only the signed-in owner can access the
                saved schedule. Keep the app open for reminders and automatic
                missed-dose checks. This is a hackathon prototype.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.target);
                  save(
                    {
                      ...s,
                      name: f.get("name").trim() || s.name,
                      carer: f.get("carer").trim() || s.carer,
                      alerts: f.has("alerts"),
                      grace: +f.get("grace"),
                    },
                    "Preferences saved",
                  );
                }}
              >
                <label>
                  Patient name
                  <input
                    name="name"
                    defaultValue={s.name}
                    required
                    maxLength="45"
                  />
                </label>
                <label>
                  Caregiver name
                  <input
                    name="carer"
                    defaultValue={s.carer}
                    required
                    maxLength="45"
                  />
                </label>
                <label>
                  Minutes before a dose is marked missed
                  <input
                    type="number"
                    name="grace"
                    min="1"
                    max="180"
                    required
                    defaultValue={s.grace}
                  />
                </label>
                <label>
                  <input
                    name="alerts"
                    type="checkbox"
                    defaultChecked={s.alerts}
                  />{" "}
                  Show missed doses in the caregiver feed
                </label>
                <div className="flex wrap">
                  <button className="primary">Save settings</button>
                  <button
                    className="soft"
                    type="button"
                    onClick={async () => {
                      if (!window.Notification)
                        return flash("Browser notifications unavailable");
                      if (localStorage.remind === "yes") {
                        localStorage.remind = "";
                        flash("Browser reminders off");
                        return;
                      }
                      try {
                        if (
                          (await Notification.requestPermission()) === "granted"
                        ) {
                          new Notification("MediRemind reminders enabled");
                          localStorage.remind = "yes";
                          flash("Browser reminders on");
                        } else flash("Permission denied");
                      } catch {
                        flash("Browser notifications unavailable");
                      }
                    }}
                  >
                    Toggle browser reminders
                  </button>
                </div>
              </form>
            </section>
            <section>
              <h2>{s.demo ? "Demo mode · " + fmt(clock) : "Device clock"}</h2>
              <p>
                The sample day begins at 1:55 PM and pauses after an hour. Both
                actions below replace all saved records.
              </p>
              <div className="flex wrap">
                {["Reset demo", "Start empty with device time"].map((v, i) => (
                  <button
                    className="soft"
                    key={v}
                    onClick={async () => {
                      if (confirm("Replace all records?")) {
                        let x = seed();
                        const saved = await save(
                          i
                            ? { ...x, demo: 0, meds: [], logs: {}, seen: [] }
                            : x,
                          "Schedule reset",
                        );
                        if (saved) navigate(0);
                      }
                    }}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) open("");
          }}
        >
          <section role="dialog" aria-modal="true">
            <button
              aria-label="Close"
              className="close"
              onClick={() => open("")}
            >
              <X />
            </button>
            {modal === "notifications" && (
              <>
                <h2>Notifications</h2>
                {pending.map((m) => (
                  <article key={m.id}>
                    <Clock3 />
                    {m.name} · {fmt(m.time)}
                  </article>
                ))}
                {!pending.length && <p>No pending doses today.</p>}
                {low.map((m) => (
                  <article key={m.id}>
                    {m.name} · {m.stock} left
                    <button className="link" onClick={() => refill(m)}>
                      Refill
                    </button>
                  </article>
                ))}
                {s.alerts && alerts}
              </>
            )}
            {modal === "dose" && (
              <>
                <Icon m={med} />
                <h2>
                  {med.name} · {med.dose}
                </h2>
                <p>
                  {date} · {fmt(med.time)} · {status(s, med, d)}
                </p>
                <p>{med.note}</p>
                {offset <= 0 && (
                  <div className="flex wrap">
                    <button
                      className="primary"
                      onClick={() => log(med, "Taken")}
                    >
                      <Check />
                      Mark as taken
                    </button>
                    <button className="soft" onClick={() => log(med, "Missed")}>
                      Mark as missed
                    </button>
                    {status(s, med, d) !== "Upcoming" && (
                      <button className="link" onClick={() => log(med, null)}>
                        Clear entry
                      </button>
                    )}
                  </div>
                )}
                <p>
                  Record what happened. Follow your prescription for timing and
                  dosing.
                </p>
              </>
            )}
            {modal === "refill" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  save(
                    {
                      ...s,
                      meds: s.meds.map((m) =>
                        m.id === med.id
                          ? {
                              ...m,
                              stock: m.stock + Number(e.target.qty.value),
                            }
                          : m,
                      ),
                    },
                    "Supply updated",
                  );
                }}
              >
                <h2>Refill {med.name}</h2>
                <label>
                  Doses to add
                  <input
                    name="qty"
                    required
                    type="number"
                    min="1"
                    max="9999"
                    defaultValue="30"
                  />
                </label>
                <button className="primary">Confirm refill</button>
              </form>
            )}
            {modal === "form" && (
              <>
                <h2>{draft.id ? "Edit" : "Add"} medication</h2>
                <p>One daily dose per entry. Use sample data only.</p>
                <label className="soft scan">
                  <ScanLine />
                  Scan label or prescription
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    onChange={(e) => read(e.target.files[0])}
                  />
                </label>
                <button
                  type="button"
                  className="link"
                  disabled={ocr.startsWith("Reading image")}
                  onClick={example}
                >
                  Try a sample label
                </button>
                {ocr && <p>{ocr}</p>}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const m = {
                      ...draft,
                      stock: +draft.stock,
                      id: draft.id || crypto.randomUUID(),
                      start:
                        draft.start ||
                        (draft.time < clock ? day(shift(now, 1)) : today),
                      end: "",
                    };
                    save(
                      {
                        ...s,
                        meds: draft.id
                          ? s.meds.map((v) => (v.id === m.id ? m : v))
                          : [...s.meds, m],
                      },
                      "Medication saved · " + m.start,
                    );
                  }}
                >
                  {["name", "dose", "time", "note", "stock"].map((k, i) => (
                    <label key={k}>
                      {
                        [
                          "Medication name",
                          "Strength or dose",
                          "Daily reminder",
                          "Label instructions (optional)",
                          "Doses in stock",
                        ][i]
                      }
                      <input
                        type={i === 2 ? "time" : i === 4 ? "number" : "text"}
                        required={i !== 3}
                        min={i === 4 ? 0 : undefined}
                        max={i === 4 ? 9999 : undefined}
                        maxLength={100}
                        value={draft[k]}
                        onChange={(e) =>
                          edit({ ...draft, [k]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                  {!draft.id && draft.time < clock && (
                    <p>This time has passed. Reminders start tomorrow.</p>
                  )}
                  <div className="flex">
                    <button
                      disabled={ocr.startsWith("Reading image")}
                      className="primary"
                    >
                      Save medication
                    </button>
                    {draft.id && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          if (confirm("Stop this schedule from today?"))
                            save(
                              {
                                ...s,
                                meds: s.meds.map((m) =>
                                  m.id === draft.id ? { ...m, end: today } : m,
                                ),
                              },
                              "Schedule stopped",
                            );
                        }}
                      >
                        Stop schedule
                      </button>
                    )}
                  </div>
                </form>
              </>
            )}
          </section>
        </div>
      )}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </>
  );
}
