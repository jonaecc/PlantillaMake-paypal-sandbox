// Solo el contexto del runtime puede autorizar endpoints de la tienda.
export function produccion(req, context) {
  if (context?.deploy?.context !== "production" || context.deploy.published !== true) return false;
  const q = new URL(req.url).searchParams;
  if (["pp", "paypal", "sandbox", "token", "PayerID"].some(k => q.has(k))) return false;
  const env = globalThis.Netlify?.env;
  return env?.get("VENTAS") !== "prueba" && env?.get("PAYPAL_SANDBOX") !== "si";
}

export function prepararEntregas(env) {
  return env.CONTEXT === "production" && env.VENTAS !== "prueba" && env.PAYPAL_SANDBOX !== "si";
}