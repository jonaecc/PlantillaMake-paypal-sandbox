function iniciarPortada(){
 const $=id=>document.getElementById(id);
 const pasos=[...document.querySelectorAll('[data-pag]')];
 const modal=$('paginaGuia'), ampliar=$('ampliarGuia');
 let actual=2;
 function elegir(i){
  actual=(i+pasos.length)%pasos.length;
  pasos.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===actual)));
  const paso=pasos[actual],n=paso.dataset.pag;
  const img=ampliar.querySelector('img');
  img.src='/muestra/guia-'+n+'.jpg';
  img.alt=paso.querySelector('b').textContent;
  ampliar.querySelector('span').textContent='Ampliar página '+n;
  if(modal.open){
   modal.querySelector('strong').textContent='Pedidos · Pág. '+n;
   modal.querySelector('img').src=img.src;
   modal.querySelector('img').alt=img.alt;
   modal.scrollTo(0,0);
  }
 }
 pasos.forEach((b,i)=>b.onclick=()=>elegir(i));
 ampliar.onclick=()=>{modal.showModal();elegir(actual)};
 $('anteriorGuia').onclick=()=>elegir(actual-1);
 $('siguienteGuia').onclick=()=>elegir(actual+1);
 $('cerrarGuia').onclick=()=>modal.close();
 const ideas=[
  'En mi tienda de Pedidos quiero que el cliente pueda marcar un pedido como regalo y dejar una dedicatoria. Mostrala en el panel de producción sin cambiar el cálculo del precio.',
  'En Turnos quiero ofrecer una lista de espera cuando el día está completo. Si se libera un horario, quiero poder avisar desde el panel sin reservarlo automáticamente.',
  'En Órdenes quiero filtrar los presupuestos enviados hace más de siete días que siguen sin respuesta, para saber a quién contactar.',
  'En Ropa quiero mostrar las medidas de cada talle junto al selector del producto. Quiero cargar las medidas desde mi panel sin cambiar cómo se descuenta el stock.',
  'En Clases quiero imprimir una lista de asistencia por taller y fecha. Incluí solo los nombres de las personas inscriptas y una casilla para marcar su asistencia.',
  'En Alquileres quiero indicar qué alojamientos aceptan mascotas y permitir que los clientes filtren por esa opción sin alterar la disponibilidad.'
 ];
 function ejemplo(){
  $('mensajeIA').textContent=ideas[$('idea').selectedIndex]+' Leé el mapa del proyecto y explicame qué archivos tocarías y cómo probar el cambio. Esperá mi confirmación antes de editar.';
  $('copiarIdea').textContent='Copiar mensaje para la IA';
 }
 $('idea').onchange=ejemplo;ejemplo();
 $('copiarIdea').onclick=async()=>{
  const mensaje=$('mensajeIA');
  try{await navigator.clipboard.writeText(mensaje.textContent);$('copiarIdea').textContent='Mensaje copiado'}
  catch{const sel=getSelection();sel.selectAllChildren(mensaje);$('copiarIdea').textContent='Seleccionado para copiar'}
 };
 api('catalogo').then(datos=>{
  const precios=[];
  for(const k of Object.keys(modelos)){
   const precio=datos[k],destino=$('importe-'+k);
   if(!destino)continue;
   destino.textContent=precio?'$'+precio.toLocaleString('es-AR')+' ARS':'Solo demo';
   if(precio)precios.push(precio);
   if(precio && datos._modo==='produccion'){
    const comprar=document.createElement('a');
    comprar.href='?app='+k+'&comprar=1';
    comprar.textContent='Comprar';
    comprar.className='pedir';
    comprar.setAttribute('aria-label','Comprar '+modelos[k].titulo);
    destino.closest('article').querySelector('nav').append(comprar);
   }
  }
  if(datos._modo==='prueba')$('valor').textContent='Modo de prueba · Sin cobros ni descargas';
  else if(!precios.length)$('valor').textContent='Ventas pausadas · Podés probar las demos';
  else if(new Set(precios).size===1)$('valor').textContent='Pago único de $'+precios[0].toLocaleString('es-AR')+' ARS por plantilla';
 }).catch(()=>{$('valor').textContent='Consultá el precio en la demo de cada plantilla'});
}