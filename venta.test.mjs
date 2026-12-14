import { test } from "node:test";
import assert from "node:assert/strict";
import { vender, productos } from "./vender.mjs";

for (const app of Object.keys(productos)) test("Compra y entrega de " + app, async () => {
  const variables = { SITE_URL:"https://tienda.example", VENTAS:"produccion", MP_ACCESS_TOKEN:"simulado", ["PRECIO_"+app.toUpperCase()]:"500", ["DRIVE_"+app.toUpperCase()]:"https://drive.google.com/ejemplo-"+app };
  const env = {get:k=>variables[k]};
  const data = new Map();
  const store = { get:k=>data.get(k), setJSON:(k,v)=>data.set(k,v) };
  let preferencia, pago;
  async function mp(url, opciones) {
    if (url.endsWith("/preferences")) {
      preferencia = JSON.parse(opciones.body);
      return Response.json({id:"pref",init_point:"https://example.com",sandbox_init_point:"https://prueba.example.com"});
    }
    return Response.json(url.includes("/search?") ? {results:[pago]} : pago);
  }
  async function api(q, method="GET") {
    const r = await vender(new Request(variables.SITE_URL+"/api/venta?accion="+q,{method}),store,env,mp);
    return r.json();
  }
  const catalogo = await api("catalogo");
  assert.equal(catalogo[app],500);
  assert.ok(!JSON.stringify(catalogo).includes("drive"));
  const {ref} = await api("comprar&app="+app,"POST");
  assert.equal(preferencia.external_reference,ref);
  assert.equal(preferencia.items[0].unit_price,500);
  assert.ok(preferencia.back_urls.success.startsWith(variables.SITE_URL));
  const base = {external_reference:ref,currency_id:"ARS",transaction_amount:500,status:"approved",live_mode:true};
  for (const caso of [{status:"pending"},{status:"rejected"},{currency_id:"USD"},{transaction_amount:10},{external_reference:"otra"},{live_mode:false},{transaction_amount_refunded:5}]) {
    pago={...base,...caso};
    assert.equal((await api("estado&compra="+ref+"&pago=123")).descarga,undefined);
  }
  pago=base;
  assert.equal((await api("estado&compra="+ref)).descarga,variables["DRIVE_"+app.toUpperCase()]);
  assert.equal((await api("estado&compra="+ref+"&pago=123")).descarga,variables["DRIVE_"+app.toUpperCase()]);
  variables.VENTAS="prueba";
  const prueba=await api("comprar&app="+app,"POST");
  pago={...base,external_reference:prueba.ref,live_mode:false};
  assert.equal((await api("estado&compra="+prueba.ref)).estado,"prueba");
  assert.equal((await api("estado&compra="+prueba.ref)).descarga,undefined);
  delete variables.VENTAS;
  assert.equal((await api("catalogo"))[app],null);
});

import venta from "./netlify/functions/venta.mjs";

test("La vidriera sin configurar muestra las seis demos y rechaza compras", async () => {
  const base = "https://tienda.example/api/venta?accion=";
  const res = await venta(new Request(base + "catalogo"));
  assert.equal(res.status, 200);
  const catalogo = await res.json();
  assert.equal(Object.keys(catalogo).length, 6);
  for (const app of Object.keys(productos)) {
    assert.equal(catalogo[app], null);
    const pago = await venta(new Request(base + "comprar&app=" + app, { method: "POST" }));
    assert.equal(pago.status, 503);
  }
});
