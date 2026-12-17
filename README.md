# TuAppLista

**Vidriera con modo de prueba y producción.** Importá este repositorio privado en Netlify desde GitHub, rama `main`, directorio base en la raíz. El archivo `netlify.toml` configura Node 22, `npm test`, la carpeta pública `public` y las funciones. Sin `VENTAS` se muestran las seis demos y se bloquean las compras. Probá la portada y `/?app=turnos&vista=panel` después del despliegue.

Para verificar el proyecto localmente ejecutá `npm ci` y luego `npm test`. Las pruebas automatizadas simulan Mercado Pago y Blobs con los archivos reales.

## Cuando decidas vender

`VENTAS=prueba` usa credenciales de prueba y datos ficticios. `VENTAS=produccion` admite pagos y entregas reales tras completar la configuración indicada abajo. Sin `VENTAS`, la vidriera ignora la configuración de venta. El formulario de prueba no persiste datos personales.

Esta carpeta es la tienda del vendedor. El producto que recibe cada comprador es un único ZIP con su guía. Mantenelo fuera del sitio público. Los editores HTML antiguos con el botón de descargar contienen el código completo y son para uso privado.

## 1. Preparar cada entrega

Mantené el repositorio privado. Guardá un ZIP por rubro en `entregas/`, por ejemplo `entregas/ordenes/Ordenes.zip`. La guía `Empeza-aca.pdf` va en la raíz del ZIP. Nunca lo copies a `public/`. Para actualizarlo reemplazá el ZIP y desplegá. Las compras anteriores acceden a la versión vigente.

Después de las pruebas, `node preparar.mjs` copia los seis ZIP a `.netlify/blobs/deploy/entregas/`. Netlify los sube al almacén privado del despliegue. La tienda usa `getDeployStore()` para leerlos y el almacén persistente `compras` para pedidos, ajustes y registros. Si falta un archivo, el producto queda fuera de venta en producción. Para probar las descargas usá las pruebas automatizadas, Netlify Dev no carga estos archivos automáticamente.

## 2. Verificar la vidriera

Con las ventas desactivadas podés compartir las muestras. Cada ficha permite abrir la vista del cliente o el panel de administración sin registrarse. Las dos usan las pantallas de la plantilla con una simulación local. Los datos del panel son ficticios y quedan en memoria mientras la ficha está abierta. Para comparar los cambios guardados, alterná entre Administración y Cliente. Al recargar, los cambios de prueba se descartan. Reiniciar demo restaura los datos sin borrar la marca que estás probando. La opción Ampliar permite ver la distribución de escritorio en una pantalla grande.

En la vista del cliente se pueden probar las selecciones y recorrer formularios. La confirmación final de pedidos, turnos, reservas y solicitudes está desactivada. Los cobros del panel son ilustrativos. Las integraciones externas, la autenticación, los mensajes y los envíos reales quedan fuera de la simulación. No ingreses información personal ni datos bancarios reales. El botón Comprar app pertenece a la tienda del vendedor y se configura por separado.

El HTML incluye las interfaces de demostración y sus reglas de presentación. No contiene los ZIP de entrega ni los servicios de producción de las seis aplicaciones. Las muestras corresponden a esta versión. Si cambiás las plantillas de venta, revisá también el contenido de la vidriera.

### Recorrido sugerido para cada panel

| Enlace una vez publicada la tienda | Qué probar |
| --- | --- |
| /?app=turnos&vista=panel | Abrí Agenda, seleccioná una cita y marcá la asistencia. |
| /?app=pedidos&vista=panel | Registrá el cobro de un pedido de prueba y revisá Producción. |
| /?app=ropa&vista=panel | Editá el stock de una prenda y revisá los talles en la web. |
| /?app=clases&vista=panel | Entrá en Agenda y marcá quién asistió. |
| /?app=alquileres&vista=panel | Revisá las reservas en la grilla y editá una unidad. |
| /?app=ordenes&vista=panel | Abrí una orden nueva y armá un presupuesto. |

### Guardar el diseño

 Cada visitante puede guardar un archivo JSON con el diseño. Las imágenes se procesan en su navegador. Al iniciar la compra, la web intenta conservar localmente el último diseño y la referencia de compra. Recomendá descargar el diseño antes de pagar, en especial si va a cambiar de dispositivo.

## 3. Configurar la tienda en Netlify

En las variables de entorno de la tienda, disponibles para Functions, cargá SITE_URL con tu URL https definitiva, sin rutas, MP_ACCESS_TOKEN con la credencial de tu aplicación de Mercado Pago y VENTAS con el valor prueba. Usá los datos de prueba de tu aplicación para el ensayo. Nunca incluyas esa credencial en los archivos que entregás ni en el navegador. Dejá VENTAS sin configurar para mantener los cobros desactivados.

Configurá los precios en pesos enteros o desde Productos. Para producción configurá también `MP_WEBHOOK_SECRET` y la notificación de pagos a `/api/mp/webhook` en Mercado Pago. No se utilizan las variables `DRIVE_*` ni `GMAIL_*`.

| Página para compartir tras publicar | Precio |
| --- | --- |
| /?app=turnos | PRECIO_TURNOS |
| /?app=pedidos | PRECIO_PEDIDOS |
| /?app=clases | PRECIO_CLASES |
| /?app=ropa | PRECIO_ROPA |
| /?app=alquileres | PRECIO_ALQUILERES |
| /?app=ordenes | PRECIO_ORDENES |

Anteponé tu dominio a cada ruta. Volvé a desplegar después de cambiar variables. Un mismo sitio y una misma aplicación de Mercado Pago sirven para los seis productos. Los cobros de los negocios de tus clientes se configuran por separado en sus instalaciones.

## 4. Probar y activar

1. Abrí una ficha, cargá una marca y guardá el archivo de diseño.
2. Usá Probar compra. La función crea una preferencia de Checkout Pro con un identificador único y registra en Netlify Blobs la plantilla y el precio de ese intento.
3. Al volver, la web consulta a Mercado Pago. Comprueba referencia, importe, moneda, vendedor, entorno, estado aprobado y que no haya reintegro. El modo prueba muestra el resultado sin entregar archivos. Ensayá también pagos rechazados y pendientes. Si el cliente cierra la ventana, puede consultar la última compra desde el pie de página en ese navegador.
4. En Entregas, la prueba de Turnos permite verificar el webhook sin retorno y sin entregar archivos.
5. Verificá los seis ZIP en Productos. Con credenciales reales y `VENTAS=produccion`, comprobá el catálogo y el retorno. El servidor vuelve a consultar el pago en cada descarga y solo entrega el rubro de la compra aprobada.

## 5. Texto para sumar a la guía del comprador

Volvé a la tienda al terminar el pago. Guardá la página de confirmación en favoritos y mantené el enlace privado. Tocá **Descargar guía y plantilla (ZIP)**. Extraé todo y abrí `Empeza-aca.pdf`. La instalación corre por tu cuenta. La plantilla se entrega tal cual, sin soporte técnico oficial ni actualizaciones incluidas.

Abrí el panel y entrá en **Ajustes → Mi marca → Importar mi diseño**. Elegí el archivo mi-marca de la muestra y tocá **Guardar cambios**. También podés personalizarla desde cero. Revisá la web recargándola en otra pestaña. La vista previa al compartir el enlace en redes sigue usando el nombre y la descripción de instalación. Para actualizar esos metadatos, consultá LEEME-PRIMERO.md.

Antes de compartir la web con tus clientes, revisá el contacto, los precios, las fotos de ejemplo, las formas de cobro y el resto de los datos de tu negocio. Hacé una operación de prueba.

## Referencias

- [Retorno desde Checkout Pro](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-preferences/configure-back-urls)
- [Consulta de pagos](https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-api-payments/get-payment/get)
- [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/)

Para repetir las pruebas simuladas del servidor usá `node --test venta.test.mjs` con Node 22. Para la comprobación comercial todavía se requiere un entorno real de prueba de Mercado Pago y Netlify.


## Panel privado en /admin/

Creá ADMIN_TOKEN en Netlify para Functions con una clave exclusiva de al menos 16 caracteres, sin espacios al principio ni al final. Desplegá y abrí /admin/. Al ingresar, el panel usa una sesión privada de hasta 12 horas. Usá Salir para cerrarla. Sin ella la API del panel permanece cerrada.

El panel muestra los intentos registrados, las aprobaciones históricas y los avisos de pago aprobados recibidos desde la incorporación del panel. Una aprobación por consulta no acredita por sí sola una notificación. Los importes son brutos históricos. No hay conciliación de devoluciones.

Entregas muestra la primera solicitud del ZIP, sin confirmar que se guardó en el equipo. Para recuperar el acceso, verificá la identidad del comprador y usá Copiar enlace privado en su venta aprobada. Quien tenga la referencia de compra puede descargar mientras el pago siga válido. El correo es solo de contacto.

Los ajustes de Productos prevalecen sobre las variables de precios. Pausar una plantilla conserva su demo y las descargas de compras aprobadas. Ajustes permite indicar el nombre y correo para consultas de compra.

## Verificación opcional en dos pasos

En Ajustes, elegí Activar segundo paso. Escaneá el QR con el autenticador, guardá por separado el código de recuperación y confirmá con los seis dígitos de la app. La configuración vence en diez minutos. Al iniciar sesión, ingresá la clave y luego un código nuevo. Si perdiste el celular, ingresá el código de recuperación en lugar de los seis dígitos. Es de un solo uso, desactiva el segundo paso y permite volver a configurarlo. Para desactivar normalmente usá un código nuevo en Ajustes.

## Recuperar una descarga interrumpida

Antes de ir a Mercado Pago, la tienda intenta guardar en el navegador las últimas seis referencias de producción pendientes de confirmación. Al abrir la portada o una demo, al volver con el botón Atrás o al recuperar la conexión, consulta a Mercado Pago a través de la API de venta. Solo muestra el aviso para pagos aprobados vigentes. Una solicitud del ZIP puede haberse interrumpido. El comprador quita el aviso con **Ya guardé el ZIP** y puede seguir usando su enlace privado.

El aviso depende de los datos de ese navegador. En otro dispositivo, después de borrar los datos o al cerrar una sesión privada, usá el enlace de compra guardado. No se identifica al comprador por IP. En un equipo compartido, otras personas con el mismo perfil del navegador podrían acceder a las compras guardadas.

## Portada comercial

La portada de `public/index.html` usa `portada.css` y `portada.js`. Lee los importes del catálogo y abre el formulario de la plantilla elegida solo cuando la venta está activa en producción. Los enlaces de demo siguen disponibles al pausar un producto. Las imágenes en `public/muestra` incluyen las pantallas de ejemplo y las páginas 2, 6 y 29 de Pedidos. Revisá esos extractos cuando cambie la guía. El resto del PDF y los seis ZIP deben permanecer fuera de `public`.

## Seguridad del panel y de la portada

El panel genera automáticamente una clave de firma aleatoria en el almacén privado acceso-panel. Si preferís administrarla en Netlify, configurá SESSION_SECRET para Functions con una clave aleatoria independiente de al menos 24 caracteres, distinta de ADMIN_TOKEN. Al cambiar la firma hay que ingresar de nuevo. Salir revoca la sesión actual sin cerrar los demás dispositivos.

La política de seguridad de netlify.toml autoriza los scripts internos de la portada y las seis demostraciones por su hash. Si los editás, revisá el código y ejecutá node politica.mjs para actualizar los hashes antes de npm test. Comprobá la portada y los paneles de muestra en la vista previa.
