const APP_ID="miappfacil";
import { createHmac, createHash, timingSafeEqual } from "node:crypto";

export const COOKIE = "maf_session";
export const SESSION_SECONDS = 12 * 60 * 60; // la sesión dura 12 horas
export const MAX_FAILS = 5; // intentos fallidos antes de bloquear
const BASE_LOCK_MS = 15 * 60 * 1000; // 15 minutos, se duplica en cada nueva tanda de fallos
const MAX_LOCK_MS = 24 * 60 * 60 * 1000;

const b64 = (buf) => Buffer.from(buf).toString("base64url");
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

// Sin ADMIN_TOKEN (o con menos de 16 caracteres) el panel queda bloqueado.
export const panelEnabled = (adminToken) => typeof adminToken === "string" && adminToken.length >= 16;
export const checkPassword = (adminToken, given) => panelEnabled(adminToken) && safeEq(given ?? "", adminToken);

// La clave de firma sale de SESSION_SECRET o, si no existe, de la propia clave del panel:
// cambiar la clave cierra todas las sesiones abiertas.
function secretFor(adminToken, sessionSecret) {
  return sessionSecret && sessionSecret.length >= 16
    ? sessionSecret
    : createHmac("sha256", adminToken).update(`${APP_ID}-session-key`).digest("hex");
}
// "epoch" cambia cuando se activa o desactiva el segundo paso: todas las sesiones abiertas antes dejan de valer.
const sign = (secret, exp, epoch = "") => b64(createHmac("sha256", secret).update(epoch ? `v1.${exp}.${epoch}` : `v1.${exp}`).digest());

export function makeCookie(adminToken, sessionSecret, now = Date.now(), epoch = "") {
  const exp = Math.floor(now / 1000) + SESSION_SECONDS;
  const value = `${exp}.${sign(secretFor(adminToken, sessionSecret), exp, epoch)}`;
  return `${COOKIE}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/api/panel; Max-Age=${SESSION_SECONDS}`;
}
export const clearCookie = () => `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/api/panel; Max-Age=0`;

export function hasSession(req, adminToken, sessionSecret, now = Date.now(), epoch = "") {
  if (!panelEnabled(adminToken)) return false;
  const raw = (req.headers.get("cookie") || "")
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(COOKIE + "="));
  if (!raw) return false;
  const [exp, sig] = raw.slice(COOKIE.length + 1).split(".");
  if (!/^\d+$/.test(exp || "") || !sig) return false;
  if (Number(exp) * 1000 < now) return false;
  return safeEq(sig, sign(secretFor(adminToken, sessionSecret), exp, epoch));
}

// ---------- Bloqueo por intentos fallidos (por dispositivo/red, no por cuenta: así nadie puede dejar afuera a quien administra el negocio) ----------
const lockKey = (ip) => "login_" + createHash("sha256").update(String(ip || "noip")).digest("hex").slice(0, 32);

const pausa = (i) => new Promise((ok) => setTimeout(ok, 15 + Math.random() * 40 * (i + 1)));
// Con cada MAX_FAILS fallos seguidos se bloquea, y cada tanda bloquea el doble que la anterior
const bloqueoHasta = (fails, now) => (fails % MAX_FAILS === 0 ? now + Math.min(BASE_LOCK_MS * 2 ** (fails / MAX_FAILS - 1), MAX_LOCK_MS) : null);

// Reserva un intento ANTES de evaluar la clave o el código, en un solo paso atómico: así una ráfaga de pedidos a la vez no puede
// evaluar más intentos de los permitidos (antes, todos se evaluaban y recién después se contaban). Si ya está bloqueado, no suma.
// Devuelve { locked, retryAfter } o { locked: false, fails, until, prevUntil } (guardar para poder devolver el intento).
export async function reserveAttempt(limites, ip, now = Date.now()) {
  const key = lockKey(ip);
  for (let i = 0; i < 12; i++) {
    const cur = await limites.getWithMetadata(key, { type: "json" });
    const rec = cur?.data || { fails: 0, until: 0 };
    if (rec.until > now) return { locked: true, retryAfter: Math.max(0, Math.ceil((rec.until - now) / 1000)) };
    const fails = rec.fails + 1;
    const until = bloqueoHasta(fails, now) ?? rec.until;
    const next = { fails, until, last: now };
    const res = cur ? await limites.setJSON(key, next, { onlyIfMatch: cur.etag }) : await limites.setJSON(key, next, { onlyIfNew: true });
    if (res?.modified !== false) return { locked: false, fails, until, prevUntil: rec.until };
    await pausa(i);
  }
  return { locked: true, retryAfter: 1 }; // demasiada gente a la vez: se frena (más seguro que dejar pasar)
}

export const clearFails = (limites, ip) => limites.delete(lockKey(ip));

// ---------- Segundo paso (app autenticadora) ----------
// La clave del segundo paso se guarda en el servidor (almacén "acceso-panel"). Mientras se está activando, queda 10 minutos "pendiente".
export const GLOBAL_2FA = "__codigos_2fa__"; // contador de códigos mal escritos de TODAS las conexiones juntas
