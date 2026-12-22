import { legacyEntry } from "./legacy.ts";
import { assistant } from './assistant.ts';
import { createRemoteJWKSet, jwtVerify } from "jose";

interface Env {
  GEMINI_API_KEY?: string;
  GEMINI_FREE_ONLY?: string;
  GEMINI_REGIONS?: string;
  DB: D1Database;
  GOOGLE_CLIENT_ID: string;
  ADMIN_EMAIL: string;
}
type Identity = { isAdmin: boolean; uid: string; email: string; displayName: string; isAnonymous: boolean; approved: boolean; trialStartedAt: number };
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
async function userFrom(request: Request, db: D1Database, admins: string): Promise<Identity | null> {
  const raw = getCookie(request); if (!raw) return null;
  const result = await db.prepare(`SELECT u.uid,u.email,u.display_name,u.is_anonymous,u.approved,u.trial_started_at FROM sessions s JOIN users u ON u.uid=s.uid WHERE s.token_hash=? AND s.expires_at>?`).bind(await digest(raw), Date.now()).first<any>();
  return result ? { uid: result.uid, email: result.email || "", displayName: result.display_name || "", isAnonymous: !!result.is_anonymous, isAdmin: !result.is_anonymous && !!result.email && admins.toLowerCase().split(",").includes(result.email.toLowerCase()), approved: !!result.approved, trialStartedAt: Number(result.trial_started_at) } : null;
}
async function entitlement(user: Identity) {
  const ends = user.trialStartedAt + TRIAL_MS;
  return { isAdmin: user.isAdmin, enabled: user.isAdmin || user.approved || Date.now() < ends, trialActive: !user.isAdmin && !user.approved && Date.now() < ends, trialStartedAt: user.trialStartedAt, trialEndsAt: ends, invoiceLimit: LIMITS.invoices, workspaceLimit: LIMITS.workspaces, productLimit: LIMITS.products, approved: user.isAdmin || user.approved };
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
  return { workspaces: workspaces.length, invoices: workspaces.reduce((n: number, w: any) => n + (Array.isArray(w.invoices) ? w.invoices.length : 0), 0), products: workspaces.reduce((n: number, w: any) => n + (Array.isArray(w.products) ? w.products.filter((p: any) => !p?.archived).length : 0), 0) };
}
const pagesOrigin = 'https://saeedzareian73-ship-it.github.io';
async function pagesFetch(request: Request, bindings: Env) {
  const url = new URL(request.url);
  if (url.pathname === '/api/pages-login' && request.method === 'GET')
    return new Response("<!doctype html><html dir=\"rtl\" lang=\"fa\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>ورود به دفتر حساب</title><body style=\"text-align:center;font:18px Tahoma;padding:36px\"><h2>دفتر حساب</h2><p id=\"msg\">برای اتصال به دفتر حساب گیت‌هاب، حساب گوگل را انتخاب کنید.</p><div id=\"login\" style=\"display:flex;justify-content:center\"></div><script>\nfunction start(){\n  google.accounts.id.initialize({client_id:\"169283426569-h35ne9ki31a5qchpn8ivo1oqeqs3nbam.apps.googleusercontent.com\",callback:({credential})=>{\n    if(window.opener)window.opener.postMessage({kind:'dh-google',credential},'https://saeedzareian73-ship-it.github.io');\n    window.close();\n  }});\n  google.accounts.id.renderButton(document.getElementById('login'),{size:'large',theme:'outline'});\n}\n</script><script src=\"https://accounts.google.com/gsi/client\" onload=\"start()\" onerror=\"document.getElementById('msg').textContent='ارتباط با گوگل برقرار نشد.'\"></script></body></html>", {headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'}});
  if (!url.pathname.startsWith('/api/') || request.headers.get('Origin') !== pagesOrigin)
    return handle(request, bindings);
  const cors = new Headers({'Access-Control-Allow-Origin':pagesOrigin,'Vary':'Origin','Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS','Access-Control-Expose-Headers':'X-DH-Session','Cache-Control':'no-store'});
  if (request.method === 'OPTIONS') return new Response(null,{status:204,headers:cors});
  const headers = new Headers(request.headers);
  headers.delete('Cookie');
  const bearer = headers.get('Authorization')?.match(/^Bearer ([a-f0-9-]{68})$/i);
  if (bearer) headers.set('Cookie','dh_session='+bearer[1]);
  const response = await handle(new Request(request,{headers}),bindings);
  const result = new Response(response.body,response);
  const session = result.headers.get('Set-Cookie')?.match(/^dh_session=([^;]+)/);
  result.headers.delete('Set-Cookie');
  if (session) result.headers.set('X-DH-Session',session[1]);
  cors.forEach((v,k)=>result.headers.set(k,v));
  return result;
}

async function handle(request: Request, bindings: Env) {
  const { DB } = bindings, url = new URL(request.url), path = url.pathname;
  if (!path.startsWith("/api/")) return legacyEntry(request, pagesOrigin);
  if (path === "/api/legacy-owner" && request.method === "POST") {
    const owner = await userFrom(request, DB, bindings.ADMIN_EMAIL);
    if (!owner || !(await entitlement(owner)).enabled) return json({}, 403);
    return json({ uid: owner.uid });
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "access-control-allow-methods": "GET,POST,PUT,OPTIONS", "access-control-allow-headers": "content-type" } });
  try {
    if (path === "/api/session" && request.method === "POST") {
      let user = await userFrom(request, DB, bindings.ADMIN_EMAIL), headers: HeadersInit = {};
      if (!user) { const uid = await ensureGuest(DB), token = await newSession(DB, uid); user = await userFrom(new Request(request.url, { headers: { cookie: cookie(token, 30 * 86400) } }), DB, bindings.ADMIN_EMAIL); headers = { "set-cookie": cookie(token, 30 * 86400) }; }
      return json({ user: { uid: user!.uid, email: user!.email, displayName: user!.displayName, isAnonymous: user!.isAnonymous }, entitlement: await entitlement(user!) }, 200, headers);
    }
    if (path === "/api/auth/logout" && request.method === "POST") {
      const token = getCookie(request); if (token) await DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(token)).run();
      return json({ ok: true }, 200, { "set-cookie": cookie("", 0) });
    }
    if (path === "/api/auth/google" && request.method === "POST") {
      const { credential, trialStartedAt: localStart } = await body(request); if (typeof credential !== "string") return json({ message: "ورود گوگل تأیید نشد." }, 400);
      const verified = await jwtVerify(credential, googleKeys, { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: bindings.GOOGLE_CLIENT_ID });
      const claims = verified.payload, sub = String(claims.sub || ""), email = String(claims.email || "");
      if (!sub || claims.email_verified !== true || !email) return json({ message: "حساب گوگل باید ایمیل تأییدشده داشته باشد." }, 403);
      const previous = await userFrom(request, DB, bindings.ADMIN_EMAIL), guest = previous?.isAnonymous ? previous : null, uid = `google:${sub}`, now = Date.now();
      const existing = await DB.prepare("SELECT * FROM users WHERE uid=?").bind(uid).first<any>();
      const trialStartedAt = Math.min(Number(existing?.trial_started_at || now), Number(guest?.trialStartedAt || now), Number.isSafeInteger(localStart) && localStart > 0 ? localStart : now);
      await DB.prepare(`INSERT INTO users(uid,email,display_name,is_anonymous,approved,trial_started_at,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET email=excluded.email,display_name=excluded.display_name,is_anonymous=0,trial_started_at=MIN(users.trial_started_at,excluded.trial_started_at)`)
        .bind(uid, email, String(claims.name || ""), 0, Number(existing?.approved || 0), trialStartedAt, now).run();
      if (guest && guest.uid !== uid) {
        await DB.batch([
          DB.prepare("INSERT INTO snapshots(uid,updated_at,encoding,part_count) SELECT ?,updated_at,encoding,part_count FROM snapshots WHERE uid=? AND NOT EXISTS(SELECT 1 FROM snapshots WHERE uid=?)").bind(uid, guest.uid, uid),
          DB.prepare("INSERT INTO snapshot_parts(uid,part_index,content) SELECT ?,part_index,content FROM snapshot_parts WHERE uid=? AND NOT EXISTS(SELECT 1 FROM snapshot_parts WHERE uid=?)").bind(uid, guest.uid, uid),
          DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(getCookie(request))),
        ]);
      }
      const token = await newSession(DB, uid), account = await userFrom(new Request(request.url, { headers: { cookie: cookie(token, 30 * 86400) } }), DB, bindings.ADMIN_EMAIL);
      return json({ user: { uid, email, displayName: String(claims.name || ""), isAnonymous: false }, entitlement: await entitlement(account!), pendingTrialUid: guest && guest.uid !== uid ? guest.uid : "" }, 200, { "set-cookie": cookie(token, 30 * 86400) });
    }
    const user = await userFrom(request, DB, bindings.ADMIN_EMAIL);
    if (path === "/api/entitlement" && request.method === "GET") return user ? json(await entitlement(user)) : json({ enabled: false }, 401);
    if (!user) return json({ message: "نشست ورود منقضی شده است." }, 401);
    const allow = await entitlement(user); if (!allow.enabled && !path.startsWith("/api/access-request") && !path.startsWith("/api/admin/")) return json({ message: "دوره آزمایشی پایان یافته است؛ برای ادامه از مدیر مجوز بگیرید.", code: "access-denied" }, 403);
    if (path === '/api/assistant') return assistant(request,bindings,user,snapshot);
    if (path === "/api/snapshot" && request.method === "GET") return json(await snapshot(DB, user.uid));
    if (path === "/api/snapshot" && request.method === "PUT") {
      const payload = await body(request), data = payload.data as { workspaces?: unknown[] } | null;
      if (!data || !Array.isArray(data.workspaces)) return json({ message: "ساختار اطلاعات حسابداری معتبر نیست." }, 400);
      const usage = countUsage(data);
      if (!user.isAdmin && !user.approved && (usage.workspaces > LIMITS.workspaces || usage.invoices > LIMITS.invoices || usage.products > LIMITS.products)) return json({ message: "سقف استفادهٔ آزمایشی تکمیل شده؛ برای ادامه از مدیر مجوز بگیرید.", code: "trial-limit-reached", usage }, 403);
      const text = JSON.stringify(data); if (text.length > 9000000) return json({ message: "حجم اطلاعات برای همگام‌سازی بیش از حد مجاز است." }, 413);
      const chunkSize = 400000, pieces = text.match(new RegExp(`.{1,${chunkSize}}`, "gs")) || [""], updated = Number(payload.updatedAt) || Date.now();
      const base = Number((data as any)._meta?.lastSyncedCloudUpdatedAt || 0);
      if (!Number.isSafeInteger(base) || base < 0 || !Number.isSafeInteger(updated) || updated <= base)
        return json({message:"زمان نسخه معتبر نیست. دوباره همگام کنید.",code:"stale-snapshot"},409);
      const statements = [
        DB.prepare("INSERT OR REPLACE INTO assistant_write_guard(uid,valid) SELECT ?,COALESCE((SELECT updated_at FROM snapshots WHERE uid=?),0)=? AND NOT EXISTS(SELECT 1 FROM assistant_receipts WHERE uid=? AND revision>?)").bind(user.uid,user.uid,base,user.uid,base),
        DB.prepare("DELETE FROM assistant_write_guard WHERE uid=?").bind(user.uid),
        DB.prepare("INSERT INTO snapshots(uid,updated_at,encoding,part_count) VALUES(?,?,?,?) ON CONFLICT(uid) DO UPDATE SET updated_at=excluded.updated_at,encoding=excluded.encoding,part_count=excluded.part_count").bind(user.uid,updated,"json",pieces.length),
        DB.prepare("DELETE FROM snapshot_parts WHERE uid=?").bind(user.uid),
      ];
      for (let i=0;i<pieces.length;i++) statements.push(DB.prepare("INSERT INTO snapshot_parts(uid,part_index,content) VALUES(?,?,?)").bind(user.uid,i,pieces[i]));
      if (statements.length > 1000) return json({ message: "تعداد بخش‌های اطلاعات از حد مجاز بیشتر است." }, 413);
      try { await DB.batch(statements); }
      catch (error) {
        if (error instanceof Error && /CHECK constraint failed.*valid/i.test(error.message))
          return json({message:"نسخهٔ ابری تغییر کرده است. قبل از ذخیره دوباره همگام کنید.",code:"stale-snapshot"},409);
        throw error;
      }
      return json({ saved: true, updatedAt: updated });
    }
    if (path === "/api/access-request" && request.method === "POST") {
      if (user.isAnonymous) return json({ message: "برای دریافت مجوز، ابتدا به حساب Google وصل شوید." }, 403);
      await DB.prepare(`INSERT INTO access_requests(uid,email,display_name,status,created_at,updated_at) VALUES(?,?,?,'pending',?,?) ON CONFLICT(uid) DO UPDATE SET email=excluded.email,display_name=excluded.display_name,status=CASE WHEN access_requests.approved=1 THEN 'approved' ELSE 'pending' END,updated_at=excluded.updated_at`).bind(user.uid,user.email,user.displayName,Date.now(),Date.now()).run();
      return json({ status: "pending" });
    }
    if (path === "/api/admin/requests" && request.method === "GET") {
      if (!user.isAdmin) return json({ message: "دسترسی مدیر لازم است." }, 403);
      const rows = await DB.prepare("SELECT uid,email,display_name,status,approved,created_at FROM access_requests ORDER BY created_at DESC LIMIT 200").all(); return json(rows.results);
    }
    const decision = path.match(/^\/api\/admin\/requests\/([^/]+)$/);
    if (decision && request.method === "POST") {
      if (!user.isAdmin) return json({ message: "دسترسی مدیر لازم است." }, 403);
      const input = await body(request); if (typeof input.enabled !== "boolean") return json({ message: "وضعیت مجوز نامعتبر است." }, 400);
      const target = decodeURIComponent(decision[1]);
      await DB.batch([
        DB.prepare("UPDATE users SET approved=?, trial_started_at=CASE WHEN ?=0 THEN MIN(trial_started_at,?) ELSE trial_started_at END WHERE uid=?").bind(input.enabled?1:0,input.enabled?1:0,Date.now()-TRIAL_MS,target),
        DB.prepare("UPDATE access_requests SET approved=?,status=?,updated_at=? WHERE uid=?").bind(input.enabled?1:0,input.enabled?"approved":"denied",Date.now(),target),
      ]); return json({ enabled: input.enabled });
    }
    return json({ message: "مسیر درخواست پیدا نشد." }, 404);
  } catch (error) {
    console.error("API request failed");
    return json({ message: "درخواست انجام نشد. دوباره تلاش کنید." }, 500);
  }
}

export default { fetch(request: Request, bindings: Env) { return pagesFetch(request, bindings); } } satisfies ExportedHandler<Env>;
