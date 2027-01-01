import http from "node:http";

/** An in-memory Redis that speaks Upstash's REST protocol, for the checks that run the built site (check-connect, check-replyalert-live). */
const kv = new Map();
const exp = new Map();
const live = (k) => {
  if ((exp.get(k) ?? Infinity) <= Date.now()) {
    kv.delete(k);
    exp.delete(k);
  }
  return kv.get(k);
};
const at = (k, make) => live(k) ?? (kv.set(k, make()), kv.get(k));
export const CMD = {
  GET: (k) => live(k) ?? null,
  SET: (k, v, ...o) => {
    const opts = o.map((x) => String(x).toUpperCase());
    if (opts.includes("NX") && live(k) !== undefined) return null;
    kv.set(k, v);
    exp.delete(k);
    const i = opts.indexOf("EX");
    if (i >= 0) exp.set(k, Date.now() + Number(o[i + 1]) * 1000);
    return "OK";
  },
  DEL: (...ks) => ks.filter((k) => live(k) !== undefined && kv.delete(k)).length,
  GETDEL: (k) => {
    const v = live(k) ?? null;
    kv.delete(k);
    return v;
  },
  GETSET: (k, v) => {
    const was = live(k) ?? null;
    kv.set(k, v);
    exp.delete(k);
    return was;
  },
  INCR: (k) => (kv.set(k, String(Number(live(k) ?? 0) + 1)), Number(kv.get(k))),
  EXPIRE: (k, s) => (live(k) === undefined ? 0 : (exp.set(k, Date.now() + Number(s) * 1000), 1)),
  TTL: (k) => (live(k) === undefined ? -2 : exp.has(k) ? Math.ceil((exp.get(k) - Date.now()) / 1000) : -1),
  EXISTS: (...ks) => ks.filter((k) => live(k) !== undefined).length,
  HSET: (k, ...p) => {
    const h = at(k, () => new Map());
    for (let i = 0; i < p.length; i += 2) h.set(p[i], p[i + 1]);
    return p.length / 2;
  },
  HGET: (k, f) => live(k)?.get(f) ?? null,
  HGETALL: (k) => [...(live(k) ?? [])].flat(),
  HMGET: (k, ...f) => f.map((x) => live(k)?.get(x) ?? null),
  HKEYS: (k) => [...(live(k)?.keys() ?? [])],
  HLEN: (k) => live(k)?.size ?? 0,
  HDEL: (k, ...f) => f.filter((x) => live(k)?.delete(x)).length,
  HSCAN: (k) => ["0", [...(live(k) ?? [])].flat()],
  SADD: (k, ...m) => m.filter((x) => !at(k, () => new Set()).has(x) && live(k).add(x)).length,
  SREM: (k, ...m) => m.filter((x) => live(k)?.delete(x)).length,
  SMEMBERS: (k) => [...(live(k) ?? [])],
  SCARD: (k) => live(k)?.size ?? 0,
  SISMEMBER: (k, m) => (live(k)?.has(m) ? 1 : 0),
  RPUSH: (k, ...v) => at(k, () => []).push(...v),
  LRANGE: (k, a, b) => (live(k) ?? []).slice(Number(a), Number(b) === -1 ? undefined : Number(b) + 1),
  LTRIM: () => "OK",
  ZADD: (k, ...p) => {
    const z = at(k, () => new Map());
    for (let i = 0; i < p.length; i += 2) z.set(p[i + 1], Number(p[i]));
    return p.length / 2;
  },
  ZREM: (k, ...m) => m.filter((x) => live(k)?.delete(x)).length,
  ZRANGE: (k, a, b, ...o) => {
    const opts = o.map((x) => String(x).toUpperCase());
    const n = (x) => (x === "+inf" ? Infinity : x === "-inf" ? -Infinity : Number(String(x).replace("(", "")));
    let r = [...(live(k) ?? [])].sort((x, y) => x[1] - y[1]);
    r = opts.includes("BYSCORE") ? r.filter(([, s]) => (String(a).startsWith("(") ? s > n(a) : s >= n(a)) && s <= n(b)) : r.slice(Number(a), Number(b) === -1 ? undefined : Number(b) + 1);
    return opts.includes("WITHSCORES") ? r.flatMap(([m, s]) => [m, String(s)]) : r.map(([m]) => m);
  },
  SCAN: (_c, ...o) => {
    const m = o[o.findIndex((x) => String(x).toUpperCase() === "MATCH") + 1];
    const re = new RegExp(`^${String(m ?? "*").replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);
    return ["0", [...kv.keys()].filter((k) => live(k) !== undefined && re.test(k))];
  },
  EVAL: () => [1, 1],
  EVALSHA: () => [1, 1],
};
const b64 = (v) => (typeof v === "string" ? (v === "OK" ? v : Buffer.from(v).toString("base64")) : Array.isArray(v) ? v.map(b64) : v);
export const unknown = new Set();
export const redis = http.createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const body = JSON.parse(raw || "[]");
  const one = (c) => {
    const [name, ...a] = c;
    const f = CMD[String(name).toUpperCase()];
    if (!f) return unknown.add(name), { error: `unknown command ${name}` };
    return { result: b64(f(...a.map((x) => (typeof x === "object" && x !== null ? JSON.stringify(x) : typeof x === "number" ? String(x) : x)))) };
  };
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(Array.isArray(body[0]) ? body.map(one) : one(body)));
});
await new Promise((r) => redis.listen(0, "127.0.0.1", r));
