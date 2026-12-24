const pad = (n) => String(n).padStart(2, "0");
function day(d) {
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}
function shift(d, i) {
  const n = new Date(d);
  n.setDate(n.getDate() + i);
  return n;
}
const stamp = (d, opt) => d.toLocaleDateString("en-US", opt);
const fmt = (t) =>
  (+t.slice(0, 2) % 12 || 12) +
  t.slice(2) +
  (+t.slice(0, 2) >= 12 ? " PM" : " AM");
const key = (m, d) => day(d) + "/" + m.id;
const active = (s, d) =>
  s.meds
    .filter((m) => m.start <= day(d) && (!m.end || day(d) < m.end))
    .sort((a, b) => a.time.localeCompare(b.time));
const status = (s, m, d) => s.logs[key(m, d)] || "Upcoming";
function seed() {
  const d = new Date(),
    logs = {};
  const meds = ["Metformin", "Vitamin D3", "Lisinopril", "Atorvastatin"].map(
    (name, i) => ({
      id: "" + i,
      name,
      dose: ["500 mg", "1000 IU", "10 mg", "20 mg"][i],
      note: ["1 tablet", "1 capsule", "1 tablet", "1 tablet"][i],
      time: ["08:00", "09:00", "14:00", "20:00"][i],
      stock: [4, 18, 26, 6][i],
      color: i,
      start: day(shift(d, -13)),
      end: "",
    }),
  );
  for (let i = 0; i < 14; i++)
    meds.forEach((m, j) => {
      if (i || j < 2)
        logs[key(m, shift(d, -i))] =
          j < [2, 4, 4, 4, 3, 4, 3, 4, 4, 3, 4, 4, 2, 4][i]
            ? "Taken"
            : "Missed";
    });
  return {
    name: "Meera Sharma",
    carer: "Ananya Sharma",
    grace: 30,
    alerts: true,
    meds,
    logs,
    seen: Object.keys(logs),
    demo: Date.now(),
  };
}
function stats(s, d) {
  const a = active(s, d),
    count = (t) => a.filter((m) => status(s, m, d) === t).length;
  return { n: a.length, t: count("Taken"), miss: count("Missed") };
}
function overdue(s, now) {
  const keys = [];
  for (let i = 0; i < 30; i++) {
    const d = shift(now, -i);
    for (const m of active(s, d)) {
      const k = key(m, d);
      if (
        !s.logs[k] &&
        +now - Date.parse(day(d) + "T" + m.time) >= s.grace * 60000
      )
        keys.push(k);
    }
  }
  return keys;
}

export function recordDose(s, m, d, value) {
  const k = key(m, d),
    logs = { ...s.logs },
    noDebit = new Set(s.noDebit || []);
  const prior = logs[k];
  let delta = 0;
  if (prior !== "Taken" && value === "Taken") {
    if (m.stock === 0) noDebit.add(k);
    else delta = -1;
  }
  if (prior === "Taken" && value !== "Taken" && !noDebit.delete(k)) delta = 1;
  if (value) logs[k] = value;
  else delete logs[k];
  return {
    ...s,
    logs,
    noDebit: [...noDebit],
    seen: s.seen.filter((v) => v !== k),
    meds: s.meds.map((v) =>
      v.id === m.id ? { ...v, stock: v.stock + delta } : v,
    ),
  };
}
export {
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
};
