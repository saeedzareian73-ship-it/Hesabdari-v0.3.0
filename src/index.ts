import { createRemoteJWKSet, jwtVerify } from "jose";

interface Env {
  DB: D1Database;
  GOOGLE_CLIENT_ID: string;
  ADMIN_EMAIL: string;
  ASSETS: Fetcher;
}
type Identity = { uid: string; email: string; displayName: string; isAnonymous: boolean; approved: boolean; trialStartedAt: number };
const TRIAL_MS = 20 * 86400000;
const LIMITS = { invoices: 10, workspaces: 5, products: 10 };
const COOKIE = "dh_session";
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
}
function cookie(value: string, maxAge: number) { return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`; }
function getCookie(request: Request) { return request.headers.get("cookie")?.split(";").map(x => x.trim()).find(x => x.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || ""; }
async function digest(value: string) { const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)); return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join(""); }
async function body(request: Request) { try { return await request.json() as Record<string, unknown>; } catch { throw new Error("درخواست ارسالی معتبر نیست."); } }
async function userFrom(request: Request, db: D1Database): Promise<Identity | null> {
  const raw = getCookie(request); if (!raw) return null;
  const result = await db.prepare(`SELECT u.uid,u.email,u.display_name,u.is_anonymous,u.approved,u.trial_started_at FROM sessions s JOIN users u ON u.uid=s.uid WHERE s.token_hash=? AND s.expires_at>?`).bind(await digest(raw), Date.now()).first<any>();
  return result ? { uid: result.uid, email: result.email || "", displayName: result.display_name || "", isAnonymous: !!result.is_anonymous, approved: !!result.approved, trialStartedAt: Number(result.trial_started_at) } : null;
}
async function entitlement(user: Identity) {
  const ends = user.trialStartedAt + TRIAL_MS;
  return { enabled: user.approved || Date.now() < ends, trialActive: !user.approved && Date.now() < ends, trialStartedAt: user.trialStartedAt, trialEndsAt: ends, invoiceLimit: LIMITS.invoices, workspaceLimit: LIMITS.workspaces, productLimit: LIMITS.products, approved: user.approved };
}
async function newSession(db: D1Database, uid: string) {
  const token = `${crypto.randomUUID()}${crypto.randomUUID().replaceAll("-", "")}`;
  await db.prepare("INSERT INTO sessions(token_hash,uid,expires_at,created_at) VALUES(?,?,?,?)").bind(await digest(token), uid, Date.now() + 30 * 86400000, Date.now()).run();
  return token;
}
async function ensureGuest(db: D1Database) {
  const uid = `guest:${crypto.randomUUID()}`, now = Date.now();
  await db.prepare("INSERT INTO users(uid,email,display_name,is_anonymous,approved,trial_started_at,created_at) VALUES(?,?,?,?,?,?,?)").bind(uid, "", "", 1, 0, now, now).run();
  return uid;
}
async function snapshot(db: D1Database, uid: string) {
  const meta = await db.prepare("SELECT updated_at,encoding,part_count FROM snapshots WHERE uid=?").bind(uid).first<any>();
  if (!meta) return null;
  const rows = await db.prepare("SELECT content FROM snapshot_parts WHERE uid=? ORDER BY part_index").bind(uid).all<any>();
  return { data: JSON.parse(rows.results.map((r: any) => r.content).join("")), updatedAt: Number(meta.updated_at) };
}
function countUsage(data: any) {
  const workspaces = Array.isArray(data?.workspaces) ? data.workspaces : [];
  return { workspaces: workspaces.length, invoices: workspaces.reduce((n: number, w: any) => n + (Array.isArray(w.invoices) ? w.invoices.length : 0), 0), products: workspaces.reduce((n: number, w: any) => n + (Array.isArray(w.products) ? w.products.length : 0), 0) };
}
async function handle(request: Request, bindings: Env) {
  const { DB } = bindings, url = new URL(request.url), path = url.pathname;
  if (!path.startsWith("/api/")) return bindings.ASSETS.fetch(request);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "access-control-allow-methods": "GET,POST,PUT,OPTIONS", "access-control-allow-headers": "content-type" } });
  try {
    if (path === "/api/session" && request.method === "POST") {
      let user = await userFrom(request, DB), headers: HeadersInit = {};
      if (!user) { const uid = await ensureGuest(DB), token = await newSession(DB, uid); user = await userFrom(new Request(request.url, { headers: { cookie: cookie(token, 30 * 86400) } }), DB); headers = { "set-cookie": cookie(token, 30 * 86400) }; }
      return json({ user: { uid: user!.uid, email: user!.email, displayName: user!.displayName, isAnonymous: user!.isAnonymous }, entitlement: await entitlement(user!) }, 200, headers);
    }
    if (path === "/api/auth/logout" && request.method === "POST") {
      const token = getCookie(request); if (token) await DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(token)).run();
      return json({ ok: true }, 200, { "set-cookie": cookie("", 0) });
    }
    if (path === "/api/auth/google" && request.method === "POST") {
      const { credential } = await body(request); if (typeof credential !== "string") return json({ message: "ورود گوگل تأیید نشد." }, 400);
      const verified = await jwtVerify(credential, googleKeys, { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: bindings.GOOGLE_CLIENT_ID });
      const claims = verified.payload, sub = String(claims.sub || ""), email = String(claims.email || "");
      if (!sub || claims.email_verified !== true || !email) return json({ message: "حساب گوگل باید ایمیل تأییدشده داشته باشد." }, 403);
      const guest = await userFrom(request, DB), uid = `google:${sub}`, now = Date.now();
      const existing = await DB.prepare("SELECT * FROM users WHERE uid=?").bind(uid).first<any>();
      const trialStartedAt = Math.min(Number(existing?.trial_started_at || now), Number(guest?.trialStartedAt || now));
      await DB.prepare(`INSERT INTO users(uid,email,display_name,is_anonymous,approved,trial_started_at,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET email=excluded.email,display_name=excluded.display_name,is_anonymous=0,trial_started_at=MIN(users.trial_started_at,excluded.trial_started_at)`)
        .bind(uid, email, String(claims.name || ""), 0, Number(existing?.approved || guest?.approved || 0), trialStartedAt, now).run();
      if (guest && guest.uid !== uid) {
        await DB.batch([
          DB.prepare("INSERT INTO snapshots(uid,updated_at,encoding,part_count) SELECT ?,updated_at,encoding,part_count FROM snapshots WHERE uid=? AND NOT EXISTS(SELECT 1 FROM snapshots WHERE uid=?)").bind(uid, guest.uid, uid),
          DB.prepare("INSERT INTO snapshot_parts(uid,part_index,content) SELECT ?,part_index,content FROM snapshot_parts WHERE uid=? AND NOT EXISTS(SELECT 1 FROM snapshot_parts WHERE uid=?)").bind(uid, guest.uid, uid),
          DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(getCookie(request))),
        ]);
      }
      const token = await newSession(DB, uid), account = await userFrom(new Request(request.url, { headers: { cookie: cookie(token, 30 * 86400) } }), DB);
      return json({ user: { uid, email, displayName: String(claims.name || ""), isAnonymous: false }, entitlement: await entitlement(account!), pendingTrialUid: guest && guest.uid !== uid ? guest.uid : "" }, 200, { "set-cookie": cookie(token, 30 * 86400) });
    }
    const user = await userFrom(request, DB);
    if (path === "/api/entitlement" && request.method === "GET") return user ? json(await entitlement(user)) : json({ enabled: false }, 401);
    if (!user) return json({ message: "نشست ورود منقضی شده است." }, 401);
    const allow = await entitlement(user); if (!allow.enabled && !path.startsWith("/api/access-request") && !path.startsWith("/api/admin/")) return json({ message: "دوره آزمایشی پایان یافته است؛ برای ادامه از مدیر مجوز بگیرید.", code: "access-denied" }, 403);
    if (path === "/api/snapshot" && request.method === "GET") return json(await snapshot(DB, user.uid));
    if (path === "/api/snapshot" && request.method === "PUT") {
      const payload = await body(request), data = payload.data as { workspaces?: unknown[] } | null;
      if (!data || !Array.isArray(data.workspaces)) return json({ message: "ساختار اطلاعات حسابداری معتبر نیست." }, 400);
      const usage = countUsage(data);
      if (!user.approved && (usage.workspaces > LIMITS.workspaces || usage.invoices > LIMITS.invoices || usage.products > LIMITS.products)) return json({ message: "سقف استفادهٔ آزمایشی تکمیل شده؛ برای ادامه از مدیر مجوز بگیرید.", code: "trial-limit-reached", usage }, 403);
      const text = JSON.stringify(data); if (text.length > 9000000) return json({ message: "حجم اطلاعات برای همگام‌سازی بیش از حد مجاز است." }, 413);
      const chunkSize = 400000, pieces = text.match(new RegExp(`.{1,${chunkSize}}`, "gs")) || [""], updated = Number(payload.updatedAt) || Date.now();
      const statements = [
        DB.prepare("INSERT INTO snapshots(uid,updated_at,encoding,part_count) VALUES(?,?,?,?) ON CONFLICT(uid) DO UPDATE SET updated_at=excluded.updated_at,encoding=excluded.encoding,part_count=excluded.part_count").bind(user.uid,updated,"json",pieces.length),
        DB.prepare("DELETE FROM snapshot_parts WHERE uid=?").bind(user.uid),
      ];
      for (let i=0;i<pieces.length;i++) statements.push(DB.prepare("INSERT INTO snapshot_parts(uid,part_index,content) VALUES(?,?,?)").bind(user.uid,i,pieces[i]));
      if (statements.length > 1000) return json({ message: "تعداد بخش‌های اطلاعات از حد مجاز بیشتر است." }, 413);
      await DB.batch(statements); return json({ saved: true, updatedAt: updated });
    }
    if (path === "/api/access-request" && request.method === "POST") {
      if (user.isAnonymous) return json({ message: "برای دریافت مجوز، ابتدا به حساب Google وصل شوید." }, 403);
      await DB.prepare(`INSERT INTO access_requests(uid,email,display_name,status,created_at,updated_at) VALUES(?,?,?,'pending',?,?) ON CONFLICT(uid) DO UPDATE SET email=excluded.email,display_name=excluded.display_name,status=CASE WHEN access_requests.approved=1 THEN 'approved' ELSE 'pending' END,updated_at=excluded.updated_at`).bind(user.uid,user.email,user.displayName,Date.now(),Date.now()).run();
      return json({ status: "pending" });
    }
    if (path === "/api/admin/requests" && request.method === "GET") {
      if (user.email.toLowerCase() !== bindings.ADMIN_EMAIL.toLowerCase()) return json({ message: "دسترسی مدیر لازم است." }, 403);
      const rows = await DB.prepare("SELECT uid,email,display_name,status,approved,created_at FROM access_requests ORDER BY created_at DESC LIMIT 200").all(); return json(rows.results);
    }
    const decision = path.match(/^\/api\/admin\/requests\/([^/]+)$/);
    if (decision && request.method === "POST") {
      if (user.email.toLowerCase() !== bindings.ADMIN_EMAIL.toLowerCase()) return json({ message: "دسترسی مدیر لازم است." }, 403);
      const input = await body(request); if (typeof input.enabled !== "boolean") return json({ message: "وضعیت مجوز نامعتبر است." }, 400);
      const target = decodeURIComponent(decision[1]);
      await DB.batch([
        DB.prepare("UPDATE users SET approved=? WHERE uid=?").bind(input.enabled?1:0,target),
        DB.prepare("UPDATE access_requests SET approved=?,status=?,updated_at=? WHERE uid=?").bind(input.enabled?1:0,input.enabled?"approved":"denied",Date.now(),target),
      ]); return json({ enabled: input.enabled });
    }
    return json({ message: "مسیر درخواست پیدا نشد." }, 404);
  } catch (error) {
    console.error("API error", error);
    return json({ message: error instanceof Error ? error.message : "خطای داخلی سرویس." }, 500);
  }
}

export default { fetch(request: Request, bindings: Env) { return handle(request, bindings); } } satisfies ExportedHandler<Env>;


