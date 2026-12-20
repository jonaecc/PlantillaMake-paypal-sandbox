import { readFile } from "node:fs/promises";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const config = {
  path: "/api/paypal",
  rateLimit: { windowLimit: 15, windowSize: 60, aggregateBy: ["ip", "domain"] }
};
const apps = ["turnos","pedidos","ropa","ordenes","alquileres","clases"];
const currencies = "AUD BRL CAD CNY CZK DKK EUR HKD HUF ILS JPY MYR MXN TWD NZD NOK PHP PLN GBP SGD SEK CHF THB USD".split(" ");
const cookie = "__Host-pp-test";
const orderID = /^[A-Z0-9]{10,32}$/;
const headers = {
  "Cache-Control":"no-store", "Referrer-Policy":"no-referrer", "X-Content-Type-Options":"nosniff",
  "Content-Type":"text/html; charset=utf-8",
  "Content-Security-Policy":"default-src 'none'; form-action 'self' https://www.sandbox.paypal.com; frame-ancestors 'none'; base-uri 'none'"
};
const off = () => new Response(null,{status:404,headers});
const page = (body,extra={}) => new Response(
  '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PayPal Sandbox</title><h1>PayPal Sandbox</h1><p>Solo prueba. Sin cobros reales. Solo Turnos incluye un ZIP de prueba sin valor comercial.</p>'+body+'</html>',
  {headers:{...headers,...extra}}
);
const setCookie = (value,seconds=900) => cookie+"="+value+"; Path=/; Max-Age="+(value?seconds:0)+"; Secure; HttpOnly; SameSite=Lax";
const sign = (secret,value) => createHmac("sha256",secret).update("sandbox-order:"+value).digest("hex");

// El archivo es fijo, privado y verificable. No se admiten rutas del navegador.
const fixture = "sandbox-files/turnos-prueba.zip";
const digest = "cfad95ce0fad6a1fcfffeab0f0a84747b0b8be3135938edac43f6a60fd9655e0";
const grant = (secret,scope,order,ref,exp) =>
  sign(secret,["download",scope,order,ref,exp].join("|"));

async function download(req,url,scope,secret) {
  if (req.method!=="GET" || url.searchParams.size!==3 || !secret) return off();
  const ref=url.searchParams.get("ref");
  const saved=req.headers.get("cookie")?.split(/;\s*/).find(s=>s.startsWith(cookie+"="));
  const [,order,exp,mac]=saved?.match(/^__Host-pp-test=zip\.([A-Z0-9]{10,32})\.(\d{13})\.([a-f0-9]{64})$/) || [];
  if (!order || !ref || !/^[a-f0-9-]{36}$/.test(ref) || Number(exp)<=Date.now() ||
      !timingSafeEqual(Buffer.from(mac),Buffer.from(grant(secret,scope,order,ref,exp)))) return off();
  const bytes=await readFile(fixture);
  if (createHash("sha256").update(bytes).digest("hex")!==digest) return off();
  return new Response(bytes,{headers:{...headers,"Content-Type":"application/zip",
    "Content-Disposition":'attachment; filename="turnos-prueba.zip"',"Cache-Control":"private, no-store"}});
}

async function checkout(req,context) {
  if (!["deploy-preview","branch-deploy","dev"].includes(context?.deploy?.context)
      || context.deploy.published !== false) return off();
  const url = new URL(req.url);
  const env = globalThis.Netlify?.env;
  if (url.pathname !== config.path || url.protocol !== "https:" ||
      env?.get("PAYPAL_SANDBOX") !== "si" || env.get("PAYPAL_SANDBOX_ORIGIN") !== url.origin) return off();
  const app = url.searchParams.get("app");
  const currency_code = env.get("PAYPAL_SANDBOX_CURRENCY");
  if (!currencies.includes(currency_code)) return off();
  const valid = ["HUF","JPY","TWD"].includes(currency_code) ? /^[1-9]\d{0,8}$/ : /^(0|[1-9]\d{0,8})\.\d{2}$/;
  const merchant=env.get("PAYPAL_SANDBOX_MERCHANT_ID");
  const prices = new Map();
  for (const id of apps) {
    if (id==="turnos" && !/^[A-Z0-9]{13}$/.test(merchant || "")) continue;
    const v = env.get("PAYPAL_SANDBOX_PRECIO_"+id.toUpperCase());
    if (valid.test(v) && Number(v)>0) prices.set(id,v);
  }
  if (url.searchParams.has("pp") && !app) return off();
  if (req.method==="GET" && !app) {
    return page([...prices].map(([id,v])=>'<p><a href="?app='+id+'">'+id+' · '+v+' '+currency_code+'</a></p>').join("") || "No hay importes de prueba.");
  }
  if (!prices.has(app)) return off();
  const value = prices.get(app);
  const price = value+" "+currency_code;
  const back = url.origin+config.path+"?app="+app;
  const step = url.searchParams.get("pp");
  const deliver=app==="turnos";
  const scope=(deliver ? [back,price,merchant] : [back,price]).join("|");
  if (step==="download") {
    if (!deliver) return off();
    return download(req,url,scope,env.get("PAYPAL_SANDBOX_SECRET"));
  }
  if (req.method==="GET") {
    if (step==="cancel") return page("Prueba cancelada.",{"Set-Cookie":setCookie("")});
    if (step && (step!=="return" || !orderID.test(url.searchParams.get("token")))) return off();
    return page('<form method="post"><input type="hidden" name="price" value="'+price+'"><button>'+
      (step?"Confirmar prueba":"Probar PayPal")+" · "+app+" · "+price+"</button></form>",
      {"Referrer-Policy":"same-origin"});
  }
  if (req.method!=="POST" || req.headers.get("origin")!==url.origin ||
      req.headers.get("content-type")!=="application/x-www-form-urlencoded" ||
      new URLSearchParams(await req.text()).get("price")!==price) return off();
  const create = step===null;
  const order = url.searchParams.get("token");
  if (!create && (step!=="return" || !orderID.test(order))) return off();
  const id = env.get("PAYPAL_SANDBOX_CLIENT_ID"), secret = env.get("PAYPAL_SANDBOX_SECRET");
  if (!id || !secret) return off();
  // Estado de 15 minutos ligado a esta orden. Nunca se usa el almacén de la tienda.
  const payload = (token,ref,exp) => [scope,token,ref,exp].join("|");
  let ref;
  if (create) ref = randomUUID();
  else {
    const saved = req.headers.get("cookie")?.split(/;\s*/).find(s=>s.startsWith(cookie+"="));
    const [,reference,exp,mac] = saved?.match(/^__Host-pp-test=([a-f0-9-]{36})\.(\d{13})\.([a-f0-9]{64})$/) || [];
    if (!reference || Number(exp)<=Date.now() ||
      !timingSafeEqual(Buffer.from(mac),Buffer.from(sign(secret,payload(order,reference,exp))))) return off();
    ref = reference;
  }
  async function post(path,authorization,body,extra={}) {
    const r = await fetch("https://api-m.sandbox.paypal.com"+path,{
      method:"POST",redirect:"error",headers:{Authorization:authorization,...extra},body
    });
    if (!r.ok) throw Error();
    return r.json();
  }
  const auth = await post("/v1/oauth2/token","Basic "+Buffer.from(id+":"+secret).toString("base64"),
    new URLSearchParams({grant_type:"client_credentials"}));
  if (!auth.access_token) throw Error();
  const body = create ? {
    intent:"CAPTURE",purchase_units:[{reference_id:ref,description:app,amount:{currency_code,value}}],
    payment_source:{paypal:{experience_context:{shipping_preference:"NO_SHIPPING",
      return_url:back+"&pp=return",cancel_url:back+"&pp=cancel"}}}
  } : {};
  const data = await post("/v2/checkout/orders"+(create?"":"/"+order+"/capture"),
    "Bearer "+auth.access_token,JSON.stringify(body),{
      "Content-Type":"application/json","PayPal-Request-Id":create?ref:"c-"+ref,Prefer:"return=representation"
    });
  if (create) {
    const link = new URL(data.links?.find(l=>["approve","payer-action"].includes(l.rel))?.href);
    if (!orderID.test(data.id) || link.origin!=="https://www.sandbox.paypal.com" ||
        link.username || link.password || link.searchParams.get("token")!==data.id) return off();
    const exp = Date.now()+900000;
    const state = ref+"."+exp+"."+sign(secret,payload(data.id,ref,exp));
    return new Response(null,{status:303,headers:{...headers,Location:link.href,"Set-Cookie":setCookie(state)}});
  }
  const unit = data.purchase_units?.[0], captures = unit?.payments?.captures, cap = captures?.[0];
  if (data.id!==order || data.status!=="COMPLETED" || data.purchase_units?.length!==1 ||
      unit.reference_id!==ref || captures?.length!==1 || cap.status!=="COMPLETED" ||
      cap.amount?.value!==value || cap.amount.currency_code!==currency_code) return off();
  if (deliver) {
    if (unit.payee?.merchant_id!==merchant || !cap.id) return off();
    // Reemplaza la sesión de pago. Se permiten reintentos durante cinco minutos.
    const exp=Date.now()+300000;
    const state=["zip",order,exp,grant(secret,scope,order,ref,exp)].join(".");
    return page('Prueba confirmada por PayPal Sandbox. <a href="?app=turnos&amp;pp=download&amp;ref='+ref+
      '">Descargar ZIP de prueba de Turnos</a> (disponible durante 5 minutos).',{"Set-Cookie":setCookie(state,300)});
  }
  return page("Prueba confirmada por PayPal Sandbox.",{"Set-Cookie":setCookie("")});
}

export default async (req,context) => {
  try { return await checkout(req,context); }
  catch { return new Response("No se pudo verificar la prueba.",{status:502,headers}); }
};