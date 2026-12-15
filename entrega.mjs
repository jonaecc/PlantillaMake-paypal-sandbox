import nodemailer from "nodemailer";

// Una compra conserva una única reserva de envío, incluso si coinciden retorno y webhook.
export async function entregar(store,env,ref,venta,pago,titulo,link,crearTransporte=nodemailer.createTransport) {
  await store.setJSON("aprobada/"+ref,{pago:String(pago.id),fecha:new Date().toISOString(),modo:venta.modo},{onlyIfNew:true});
  if (venta.modo!=="produccion") return;
  return enviarCorreo(store,env,ref,venta,titulo,link,crearTransporte,false);
}

export function pruebaPropietario(store,env,ref,venta,titulo,link,crearTransporte=nodemailer.createTransport) {
  if (venta.modo!=="prueba" || env.get("VENTAS")!=="prueba") throw Error("Modo incorrecto");
  return enviarCorreo(store,env,ref,venta,titulo,link,crearTransporte,true);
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
  const reserva = await store.setJSON(clave,{estado:"en proceso",fecha:new Date().toISOString()},{onlyIfNew:true});
  if (!reserva.modified) return "revisar";
  let respuesta;
  try {
    respuesta=await transporte.sendMail({
      from:{name:"Mi App Fácil",address:user},
      to:{address:email,name:prueba?"Mi App Fácil":venta.nombre},
      subject:(prueba?"[PRUEBA] ":"")+"Tu plantilla de "+titulo+" | Mi App Fácil",
      text:texto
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
