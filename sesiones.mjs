import { randomUUID, createHash } from "node:crypto";
import { COOKIE, makeCookie, hasSession } from "./auth.mjs";

// Cada ingreso obtiene su propia firma incluso si ocurre en el mismo segundo.
export function emitir(token, secret, now, epoch) {
  const id = randomUUID();
  return makeCookie(token, secret, now, epoch + "/" + id).replace(";", "." + id + ";");
}

export async function validar(req, store, token, secret, now, epoch, salir = false) {
  const raw = (req.headers.get("cookie") || "").split(";").map(c => c.trim()).find(c => c.startsWith(COOKIE + "="));
  if (!raw) return false;
  const partes = raw.slice(COOKIE.length + 1).split(".");
  const [exp, firma, id] = partes;
  if (partes.length !== 2 && !(partes.length === 3 && /^[a-f0-9-]{36}$/.test(id))) return false;
  const cookie = COOKIE + "=" + exp + "." + firma;
  if (!hasSession({headers:new Headers({cookie})}, token, secret, now, id ? epoch + "/" + id : epoch)) return false;
  const hash = createHash("sha256").update(raw).digest("hex");
  // Guardar sólo las firmas revocadas vigentes. Evitar perder cierres simultáneos.
  for (let intento = 0; intento < 6; intento++) {
    const actual = await store.getWithMetadata("sesiones-revocadas", {type:"json"});
    if (actual?.data?.[hash]) return false;
    if (!salir) return true;
    const lista = Object.fromEntries(Object.entries(actual?.data || {}).filter(([, fin]) => fin >= now));
    lista[hash] = Number(exp) * 1000;
    const res = await store.setJSON("sesiones-revocadas", lista, actual ? {onlyIfMatch:actual.etag} : {onlyIfNew:true});
    if (res.modified) return true;
  }
  throw new Error("No se pudo cerrar la sesión. Volvé a intentar.");
}
