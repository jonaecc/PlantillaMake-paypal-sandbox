import {readFile} from "node:fs/promises";
const logo=()=>readFile("marca-correo.png");
import nodemailer from "nodemailer";

// Una compra conserva una única reserva de envío, incluso si coinciden retorno y webhook.
export async function entregar(store,env,ref,venta,pago,titulo,link,crearTransporte=nodemailer.createTransport) {
  await store.setJSON("aprobada/"+ref,{pago:String(pago.id),fecha:new Date().toISOString(),modo:venta.modo},{onlyIfNew:true});
  if (venta.modo!=="produccion") return;
  return enviarCorreo(store,env,ref,venta,titulo,link,crearTransporte,false);
}

export async function pruebaAviso(store,env,ref,venta,titulo,link,crearTransporte=nodemailer.createTransport){
  if(!venta.ensayo || venta.modo!=="prueba" || env.get("VENTAS")!=="prueba")throw Error("Prueba no autorizada");
  const estado=await enviarCorreo(store,env,ref,venta,titulo,link,crearTransporte,true);
  if(estado==="autenticacion")throw Error("Gmail pendiente");
}

export function reenviar(store,env,ref,venta,titulo,link,id,crearTransporte=nodemailer.createTransport) {
  if (venta.modo!=="prueba" || env.get("VENTAS")!=="prueba") throw Error("Modo incorrecto");
  return enviarCorreo(store,env,ref+"/"+id,venta,titulo,link,crearTransporte,true);
}

async function enviarCorreo(store,env,ref,venta,titulo,link,crearTransporte,prueba) {
  const clave = (prueba?"prueba-correo/":"correo/")+ref;
  if ((await store.get(clave,{type:"json"}))?.estado==="enviado") return "enviado";
  const user=env.get("GMAIL_USER")?.trim();
  const pass=env.get("GMAIL_APP_PASSWORD")?.replace(/\s/g,"");
  const email=prueba?user:venta.email;
  if (!user || !pass || !email || !link?.startsWith("https://drive.google.com/")) throw Error("Entrega sin configurar");
  const transporte=crearTransporte({
    host:"smtp.gmail.com",port:465,secure:true,auth:{user,pass},
    connectionTimeout:7000,greetingTimeout:7000,socketTimeout:12000,
    disableFileAccess:true,disableUrlAccess:true
  });
  const marca=env.get("MARCA")||"Mi App Fácil",soporte=env.get("SOPORTE");
  const texto = [
    prueba?"Hola, esta es la prueba de entrega de Mi App Fácil.":"Hola, "+venta.nombre+".","",
    prueba?"Plantilla de "+titulo:"Gracias por comprar la plantilla de "+titulo+" en Mi App Fácil.",
    (prueba?"Simulación sin cobro real por $":"Recibimos tu pago de $")+venta.monto.toLocaleString("es-AR")+" ARS.","",
    "Abrí esta carpeta para descargar tu aplicación y la guía:",link,"",
    "1. Descargá "+venta.k[0].toUpperCase()+venta.k.slice(1)+".zip y Empeza-aca.pdf.",
    "2. Abrí la guía y seguí los pasos para publicar tu web.",
    "3. Si guardaste tu diseño, importalo desde Ajustes → Mi marca.","",
    "Guardá este correo para volver a descargar los archivos.","Mi App Fácil"
  ].join("\r\n");
  const html=correoHTML({marca,soporte,titulo,link,venta,prueba});
  const reserva = await store.setJSON(clave,{estado:"en proceso",fecha:new Date().toISOString()},{onlyIfNew:true});
  if (!reserva.modified) return "revisar";
  let respuesta;
  try {
    respuesta=await transporte.sendMail({
      from:{name:marca,address:user},
      to:{address:email,name:prueba?"Mi App Fácil":venta.nombre},
      subject:(prueba?"[PRUEBA] ":"")+"Tu plantilla de "+titulo+" | "+marca,
      attachments:marca==="Mi App Fácil"?[{filename:"mi-app-facil.png",content:await logo(),cid:"marca@miappfacil"}]:[],
      html,replyTo:soporte||undefined,text:texto.replaceAll("Mi App Fácil",()=>marca)+(soporte?"\nAyuda: "+soporte:"")
    });
  } catch (error) {
    // Liberar solo si el servidor rechazó el envío o falló antes de transmitirlo.
    if (error.responseCode>=400 || ["EAUTH","EDNS","ECONNECTION"].includes(error.code)) {
      await store.delete(clave);
    } else {
      await store.setJSON(clave,{estado:"revisar",fecha:new Date().toISOString()});
    }
    if (prueba) return error.code==="EAUTH"?"autenticacion":"revisar";
    throw Error("Correo pendiente");
  }
  await store.setJSON(clave,{estado:"enviado",fecha:new Date().toISOString(),id:respuesta.messageId});
  return "enviado";
}

const escapar=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
export function correoHTML({marca,soporte,titulo,link,venta,prueba}){
  const zip=venta.k[0].toUpperCase()+venta.k.slice(1)+".zip";
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f4f6fb;color:#16382f;font:16px/1.55 Arial,sans-serif">
  <table role="presentation" width="100%" cellspacing="0"><tr><td align="center" style="padding:24px 8px">
  <table role="presentation" width="100%" cellspacing="0" style="max-width:560px;background:white;border-radius:16px;overflow:hidden">
  <tr><td style="background:#101e42;color:white;padding:26px;font-size:21px">${marca==="Mi App Fácil"?'<img width="190" alt="Mi App Fácil" src="cid:marca@miappfacil">':escapar(marca)}</td></tr>
  <tr><td style="padding:26px">
  ${prueba?"<b>Prueba de entrega · Sin cobro real</b>":"Hola, "+escapar(venta.nombre)+"."}
  <h1 style="font-size:30px;line-height:1.12;letter-spacing:-1px">Tu plantilla de ${escapar(titulo)} está lista</h1>
  <p>${prueba?"Importe simulado":"Pago aprobado"} · $${venta.monto.toLocaleString("es-AR")} ARS</p>
  <p style="margin:28px 0"><a style="background:#244cd7;color:white;text-decoration:none;font-weight:bold;padding:15px 20px;border-radius:10px;display:inline-block" href="${escapar(link)}">Abrir carpeta en Drive ↗</a></p>
  <h2 style="font-size:19px">Primeros pasos</h2>
  <p>1. Descargá <b>${escapar(zip)}</b> y <b>Empeza-aca.pdf</b>.</p>
  <p>2. Abrí la guía y seguí las capturas para publicar tu web.</p>
  <p>3. Si guardaste tu diseño, importalo en <b>Ajustes → Mi marca</b>.</p>
  <p style="border-top:1px solid #dde5df;padding-top:16px;font-size:14px">Guardá este correo para volver a descargar los archivos.
  ${soporte?'¿Necesitás ayuda? <a href="mailto:'+escapar(soporte)+'">'+escapar(soporte)+'</a>':"Si tenés dudas, respondé a este correo."}</p>
  </td></tr></table></td></tr></table></body></html>`;
}
