const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const dinero=n=>"$"+Number(n).toLocaleString("es-AR");
const fecha=v=>new Date(v).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires",dateStyle:"short",timeStyle:"short"});
const secciones=["Inicio","Ventas","Entregas","Productos","Ajustes"];
const iconos=["M3 10L12 3L21 10V21H15V14H9V21H3Z","M5 3H19V21L15 18L12 21L9 18L5 21ZM9 8H15M9 12H14","M3 5H21V19H3ZM3 6L12 13L21 6","M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z","M3 7H7M11 7H21M3 17H13M17 17H21M7 7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M13 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"];
let datos,tab=0,reloj,ocupado=false;
const aviso=m=>{clearTimeout(reloj);$("msg").textContent=m;reloj=setTimeout(()=>$("msg").textContent="",6500)};
function salir(){$("login").reset();$("segundo").hidden=true;$("codigo").required=false;datos=null;$("vista").replaceChildren();$("app").hidden=true;$("login").hidden=false;$("clave").focus()}
async function pedir(body={}){
 if(ocupado)return;
 ocupado=true;
 document.querySelectorAll("button").forEach(b=>b.disabled=true);
 try{
  const r=await fetch("/api/panel",{method:"POST",cache:"no-store",headers:{"X-Panel":"tienda","Content-Type":"application/json"},body:JSON.stringify(body)});
  const d=await r.json();
  if(r.status===401)salir();
  if(d.error||!r.ok)return aviso(d.error||"Revisá la conexión.");
  if(body.accion==="salir")return;
  if(d.consulta){
    const {estado,pago}=d.consulta;
    const textos={sin_pago:"Sin pago encontrado para esta referencia",pending:"Pendiente",approved:"Pago aprobado",in_process:"En proceso",rejected:"Rechazado",cancelled:"Cancelado",refunded:"Reintegrado",charged_back:"Contracargo",sin_validar:"Los datos del pago no coinciden"};
    const salida=$("mp-"+body.ref);
    if(salida)salida.textContent="Mercado Pago · "+(textos[estado]||"Estado no confirmado")+(pago?" · "+pago:"")+". Consulta sin envío.";
    return;
  }
  if(d.segundo){$("segundo").hidden=false;$("codigo").required=true;$("codigo").focus();return}
  if(d.qr){
    $("preparacion").innerHTML=`<p>Escaneá el QR con tu app autenticadora o ingresá la clave manualmente. Tenés 10 minutos.</p>
    <img alt="QR para tu app autenticadora" src="${d.qr}"><code>${esc(d.secret)}</code>
    <b>Código de recuperación de un solo uso</b><code>${esc(d.respaldo)}</code>
    <form id="activar"><label><input type="checkbox" required>Guardé el código fuera de este dispositivo</label><p></p>${campo}<button>Confirmar activación</button></form>`;
    return;
  }
  if(d.enlace){
    $("enlace").hidden=false;
    $("urlPrueba").value=d.enlace;
    $("identificador").textContent="Operación "+d.referencia;
    $("urlPrueba").select();return;
  }
  $("login").reset();
  if(d.recuperar)tab=4;
  datos=d;$("login").hidden=true;$("app").hidden=false;
  $("hora").textContent="Actualizado "+fecha(new Date());
  pintar();aviso(d.recuperar?"Recuperaste el acceso. Volvé a activar el segundo paso.":body.accion==="ingresar"?"":body.accion==="reenviar"?"Gmail aceptó el correo de prueba.":body.accion?"Cambios guardados.":"");
 }catch{aviso("No se pudo actualizar el panel. Revisá la conexión.")}
 finally{ocupado=false;document.querySelectorAll("button").forEach(b=>b.disabled=false)}
}
$("login").onsubmit=e=>{e.preventDefault();pedir({accion:"ingresar",clave:$("clave").value,codigo:$("codigo").value})};
$("salir").onclick=async()=>{await pedir({accion:"salir"});salir()};
const campo='<label>Código actual de la app<input name="codigo" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required></label>';
$("actualizar").onclick=()=>pedir();
const titulo=k=>datos.items.find(p=>p.id===k).titulo;
const chip=(s,c="")=>`<span class="pill ${c}">${esc(s)}</span>`;
function filas(lista){
 return lista.map(v=>`<div class="row"><div><b>${titulo(v.k)}</b><small>${fecha(v.fecha)}</small>
 ${tab?`<small>${esc(v.nombre||"")} ${esc(v.email||(v.ensayo?"Prueba de webhook · "+v.ref.slice(0,8):"Prueba sin destinatario"))}</small><small>${v.pago?"Pago "+esc(v.pago):"Ref. "+v.ref.slice(0,8)}</small>`:""}</div>
 <div><b>${dinero(v.monto)}</b><small>${v.modo==="prueba"?"Simulación":"Venta"}</small></div>
 <div>${chip(v.aprobada?"Aprobado":"Sin confirmar",v.aprobada?"yes":"muted")}<small>${v.webhook?"Aviso recibido · "+fecha(v.webhook):"Aviso sin registro"}</small>
 ${tab===1&&v.modo==="prueba"&&datos.modo==="prueba"?`<button class="soft" data-consulta="${v.ref}">Consultar pago</button><small role="status" id="mp-${v.ref}"></small>`:""}</div>
 <div>${chip(v.correo==="enviado"?"Enviado":v.correo||"Sin envío",v.correo==="enviado"?"yes":v.correo?"":"muted")}
 ${v.envio?`<small>${fecha(v.envio)}</small>`:""}
 ${tab===2&&v.modo==="prueba"&&datos.modo==="prueba"?`<button data-ref="${v.ref}">${v.correo?"Reenviar":"Enviar"} a mi Gmail</button>`:""}</div></div>`).join("")||"<p>No hay operaciones para mostrar.</p>";
}
function pintar(){
 const {marca,modo,items,ventas,soporte}=datos;
 $("firma").hidden=marca!=="Mi App Fácil";$("marca").textContent=$("firma").hidden?marca:"";
 $("modo").textContent=modo==="prueba"?"Prueba · Sin cobros reales":modo==="produccion"?"Ventas reales":"Ventas pausadas";
 $("titulo").textContent=tab?secciones[tab]:"Resumen de ventas";
 $("nav").innerHTML=secciones.map((n,i)=>`<button data-tab="${i}" aria-current="${tab===i}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${iconos[i]}"/></svg>${n}</button>`).join("");
 const aprobadas=ventas.filter(v=>v.aprobada),pruebas=aprobadas.filter(v=>v.modo==="prueba");
 const reales=aprobadas.filter(v=>v.modo==="produccion");
 const revisar=aprobadas.filter(v=>v.correo&&v.correo!=="enviado"||!v.correo&&v.modo==="produccion");
 const ranking=items.map(p=>({...p,n:aprobadas.filter(v=>v.k===p.id&&v.modo===modo).length})).sort((a,b)=>b.n-a.n);
 const vista=$("vista");
 if(tab===0)vista.innerHTML=`
 ${revisar.length?`<div class="notice line">${revisar.length} entregas para revisar <button data-tab="2">Ver entregas</button></div>`:""}
 <div class="grid"><div class="box hero"><div><p>Ingresos brutos reales · ARS</p><strong>${dinero(reales.reduce((a,v)=>a+v.monto,0))}</strong><small>${reales.length} ventas aprobadas</small></div>
 <div class="line"><div><b>${pruebas.length}</b><small>Pruebas aprobadas</small></div><div><b>${aprobadas.filter(v=>v.correo==="enviado").length}</b><small>Compras con envío</small></div></div></div>
 <div class="box"><h2>${modo==="prueba"?"Pruebas por plantilla":"Ventas por plantilla"}</h2>${ranking.map(p=>`<div class="rank"><span>${p.titulo}</span><div><i style="width:${100*p.n/(ranking[0].n||1)}%"></i></div><b>${p.n}</b></div>`).join("")}</div></div>
 <section class="box"><div class="line"><h2>Últimas operaciones</h2><button class="soft" data-tab="1">Ver todas →</button></div><div>${filas(ventas.slice(0,5))}</div></section>`;
 if(tab===1||tab===2){
  const lista=tab===1?ventas:aprobadas;
  vista.innerHTML=`<div class="box"><div class="tools"><input id="buscar" type="search" aria-label="Buscar" placeholder="Plantilla, correo o número de pago"><select id="filtro" aria-label="Estado"><option value="">Todos los estados</option>${tab===1?'<option value="si">Aprobados</option><option value="no">Sin confirmar</option>':'<option value="si">Enviados</option><option value="no">Sin envío o a revisar</option>'}</select></div>
  <p>${tab===2?(modo==="prueba"?"Las pruebas se envían solo al Gmail de la tienda.":"Las ventas reales se envían al correo indicado por el comprador.")+" Enviado significa que Gmail aceptó el mensaje.":"Sin confirmar incluye compras que se iniciaron y no se completaron."} El aviso indica si Mercado Pago notificó la aprobación directamente desde que empezó el registro.</p>
  <div id="lista"></div></div>`;
  if(tab===2&&modo==="prueba")vista.insertAdjacentHTML("afterbegin",`<section class="box" style="margin-bottom:18px">
  <h2>Probar entrega por webhook</h2><p>Generá una compra de Turnos y abrí el enlace en una ventana privada con tu comprador de prueba. Cuando Mercado Pago avise que se aprobó, la tienda enviará un único correo real con el enlace de Drive a tu propio Gmail. No necesitás volver a la tienda.</p>
  <button id="ensayo">Crear prueba de Turnos</button>
  <div id="enlace" hidden><p><b id="identificador"></b> · Copiá el enlace antes de salir de esta pantalla.</p>
  <input id="urlPrueba" aria-label="Enlace de pago de prueba" readonly><button id="copiar" class="soft">Copiar enlace</button>
  <p>Después del pago, tocá Actualizar. Buscá «Aviso recibido» y «Enviado» en esta operación.</p></div></section>`);
  const filtrar=()=>$("lista").innerHTML=filas(lista.filter(v=>{
    const ok=tab===1?!!v.aprobada:v.correo==="enviado";
    return (!$("filtro").value||ok===($("filtro").value==="si"))&&[titulo(v.k),v.nombre,v.email,v.ref,v.pago].join(" ").toLowerCase().includes($("buscar").value.trim().toLowerCase());
  }));
  $("buscar").oninput=$("filtro").onchange=filtrar;filtrar();
 }
 if(tab===3)vista.innerHTML=`<div class="notice">Guardá cada precio en pesos enteros, sin puntos. Se aplica a las compras nuevas. Los enlaces de pago ya generados conservan su importe.</div><div class="grid">${items.map(p=>`
 <form class="box" data-id="${p.id}"><div class="line"><h2>${p.titulo}</h2><a target="_blank" rel="noopener" href="/?app=${p.id}">Ver demo ↗</a></div><br>
 <label>Precio en pesos<input type="number" name="precio" value="${p.precio}" min="1" required></label>
 <details><summary>Carpeta de Google Drive</summary><small>Si cambiás la carpeta, las compras anteriores también usarán el nuevo enlace.</small><label>Enlace de entrega<input name="link" value="${esc(p.link)}" type="url"></label></details>
 <div class="line"><label><input type="checkbox" name="activo" ${p.activo?"checked":""}>Disponible</label><button>Guardar</button></div></form>`).join("")}</div>`;
 if(tab===4)vista.innerHTML=`<div class="grid" style="align-items:start"><form class="box"><h2>Identidad y soporte</h2><p>Estos datos aparecen en la confirmación de compra y el correo de entrega.</p>
 <label>Nombre de la marca<input name="marca" value="${esc(marca)}" maxlength="50" required></label>
 <label>Correo de soporte<input type="email" name="soporte" value="${esc(soporte)}" placeholder="Opcional"></label><p>Si lo dejás vacío, las respuestas llegan al Gmail de la tienda.</p><button>Guardar cambios</button></form>
 <section class="box"><h2>Verificación en dos pasos</h2>
 ${datos.doble?`<p>Activa. Para entrar necesitás tu clave y el código de la app autenticadora.</p><form id="desactivar">${campo}<button class="soft">Desactivar verificación</button></form>`:
 `<p>Pedí un código de Google Authenticator, Microsoft Authenticator u otra app compatible cada vez que ingreses al panel.</p>
 <div id="preparacion"><button id="preparar">Activar segundo paso</button></div>`}</section></div>`;
}
$("app").onclick=e=>{
 const b=e.target.closest("button");if(!b||ocupado)return;
 if(b.id==="copiar"){
   $("urlPrueba").select();
   navigator.clipboard.writeText($("urlPrueba").value).then(()=>aviso("Enlace copiado."),()=>aviso("Copiá el enlace seleccionado."));return;
 }
 if(b.id==="ensayo"&&confirm("¿Crear una prueba que enviará un correo real a tu propio Gmail solo al recibir el aviso de pago aprobado?"))return pedir({accion:"ensayo"});
 if(b.id==="preparar")return pedir({accion:"preparar"});
 if(b.dataset.tab){tab=Number(b.dataset.tab);pintar();window.scrollTo(0,0)}
 if(b.dataset.consulta)return pedir({accion:"consultar",ref:b.dataset.consulta});
 if(b.dataset.ref&&confirm("¿Enviar un correo real con el enlace de Drive al Gmail de la tienda?"))pedir({accion:"reenviar",ref:b.dataset.ref});
};
$("vista").onsubmit=e=>{
 e.preventDefault();
 const id=e.target.dataset.id,d=Object.fromEntries(new FormData(e.target));
 if(["activar","desactivar"].includes(e.target.id))return pedir({accion:e.target.id,codigo:d.codigo});
 if(!id)return pedir({accion:"marca",...d});
 const anterior=datos.items.find(p=>p.id===id);
 const cambios={accion:"producto",id,precio:Number(d.precio)};
 if(d.link.trim()!==anterior.link)cambios.link=d.link.trim();
 if(!!d.activo!==anterior.activo)cambios.activo=!!d.activo;
 pedir(cambios);
};
