# PlantillaMake

**Vidriera con ventas desactivadas.** Importá este repositorio privado en Netlify desde GitHub, rama `main`, directorio base en la raíz. El archivo `netlify.toml` configura Node 22, `npm test`, la carpeta pública `public` y las funciones. No necesitás variables para mostrar las seis demos. Probá la portada y `/?app=turnos&vista=panel` después del despliegue.

Para verificar el proyecto localmente ejecutá `npm ci` y luego `npm test`. Los pagos de las pruebas son simulados.

## Cuando decidas vender

Las dos funciones publicables aceptan exclusivamente VENTAS=prueba. Usá MP_ACCESS_TOKEN del entorno de prueba y datos ficticios. Sin VENTAS, la vidriera ignora la configuración de venta. El formulario de simulación no persiste datos personales.

Esta carpeta es la tienda del vendedor. El producto que recibe cada comprador es el ZIP de su rubro y la guía correspondiente. Mantené ambos fuera del sitio público. Los editores HTML antiguos con el botón de descargar contienen el código completo y son para uso privado.

## 1. Preparar cada entrega

En Drive armá una carpeta independiente por rubro con su ZIP y la guía que entregarás. No compartas la carpeta superior. Comprobá con una cuenta distinta que cada enlace lleva al producto correcto. Si la opción es «Cualquier persona con el enlace», el comprador podrá reenviarlo. Con acceso restringido, tendrás que otorgar permiso al comprador en Drive por separado. Esta versión comprueba la compra y revela el enlace. No administra los permisos de Drive.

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

Agregá por cada producto un precio entero en pesos argentinos sin puntos y el enlace de la carpeta correspondiente. Un producto sin ambas variables queda fuera de venta. Si confirmás el importe del ejemplo de Turnos, su valor sería 81000.

| Página para compartir tras publicar | Precio | Entrega |
| --- | --- | --- |
| /?app=turnos | PRECIO_TURNOS | DRIVE_TURNOS |
| /?app=pedidos | PRECIO_PEDIDOS | DRIVE_PEDIDOS |
| /?app=clases | PRECIO_CLASES | DRIVE_CLASES |
| /?app=ropa | PRECIO_ROPA | DRIVE_ROPA |
| /?app=alquileres | PRECIO_ALQUILERES | DRIVE_ALQUILERES |
| /?app=ordenes | PRECIO_ORDENES | DRIVE_ORDENES |

Anteponé tu dominio a cada ruta. Volvé a desplegar después de cambiar variables. Un mismo sitio y una misma aplicación de Mercado Pago sirven para los seis productos. Los cobros de los negocios de tus clientes se configuran por separado en sus instalaciones.

## 4. Probar y activar

1. Abrí una ficha, cargá una marca y guardá el archivo de diseño.
2. Usá Probar compra. La función crea una preferencia de Checkout Pro con un identificador único y registra en Netlify Blobs la plantilla y el precio de ese intento.
3. Al volver, la web consulta a Mercado Pago. Comprueba referencia, importe, moneda, entorno, estado aprobado y que no haya reintegro. El modo prueba muestra el resultado sin entregar archivos. Ensayá también pagos rechazados y pendientes. Si el cliente cierra la ventana, puede consultar la última compra desde el pie de página en ese navegador.
4. Verificá manualmente las seis carpetas. La producción requiere una versión posterior que habilite ambas funciones, actualice el formulario y valide primero la configuración completa de Gmail y Mercado Pago.
5. Para actualizar una plantilla, cambiá el contenido de su carpeta conservando el enlace. Si cambiás la variable de Drive, las consultas de compras anteriores pasarán a apuntar al nuevo destino.

Después de publicar, configurá Notificaciones → Webhooks → Pagos en modo de prueba con https://miappfacil.netlify.app/api/mp/webhook y guardá la clave de firma en MP_WEBHOOK_SECRET en Netlify. Volvé a desplegar. Probá una operación de Checkout Pro con datos de prueba y verificá en compras la entrada aprobada/<referencia>. Una simulación genérica sin referencia de compra no genera una aprobación. El retorno verifica el pago aunque todavía no esté configurado el webhook.

El módulo de correo se prueba con servicios simulados. Usa Gmail SMTP con TLS en el puerto 465. Configurá GMAIL_USER con el correo completo y GMAIL_APP_PASSWORD con la contraseña de aplicación en las variables privadas de Netlify para Functions. Se admiten espacios entre grupos. No uses la contraseña habitual de Google. El modo de prueba nunca envía. Ante una respuesta incierta de Gmail, revisar la carpeta Enviados y el registro correo/<referencia> antes de gestionar manualmente la entrega. No hay reintento programado.

## 5. Texto para sumar a la guía del comprador

Después de pagar, abrí la carpeta de Drive, descargá el ZIP y la guía. Descomprimí la plantilla e instalala en tus cuentas de GitHub y Netlify siguiendo la guía. Usá un repositorio privado si querés mantener el código fuera de la vista pública.

Abrí el panel y entrá en **Ajustes → Mi marca → Importar mi diseño**. Elegí el archivo mi-marca de la muestra y tocá **Guardar cambios**. También podés personalizarla desde cero. Revisá la web recargándola en otra pestaña. La vista previa al compartir el enlace en redes sigue usando el nombre y la descripción de instalación. Para actualizar esos metadatos, consultá LEEME-PRIMERO.md.

Antes de compartir la web con tus clientes, revisá el contacto, los precios, las fotos de ejemplo, las formas de cobro y el resto de los datos de tu negocio. Hacé una operación de prueba.

## Referencias

- [Retorno desde Checkout Pro](https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-preferences/configure-back-urls)
- [Consulta de pagos](https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-api-payments/get-payment/get)
- [Permisos de Google Drive](https://support.google.com/drive/answer/2494822?hl=es)

Para repetir las pruebas simuladas del servidor usá `node --test venta.test.mjs` con Node 22. Para la comprobación comercial todavía se requiere un entorno real de prueba de Mercado Pago y Netlify.


## Panel privado en /admin/

Creá ADMIN_TOKEN en Netlify para Functions con una clave exclusiva de al menos 16 caracteres, sin espacios al principio ni al final. Desplegá y abrí /admin/. Al ingresar, el panel usa una sesión privada de hasta 12 horas. Usá Salir para cerrarla. Sin ella la API del panel permanece cerrada.

El panel muestra los intentos registrados, las aprobaciones históricas y los avisos de pago aprobados recibidos desde la incorporación del panel. Una aprobación por consulta no acredita por sí sola una notificación. Los importes son brutos históricos. No hay conciliación de devoluciones.

En modo prueba los datos del formulario se descartan. Desde Entregas se puede enviar manualmente una muestra real al Gmail de la tienda. Revisá Enviados antes de repetir una entrega dudosa. La confirmación de Gmail indica aceptación del mensaje, no recepción. En producción la dirección procede del formulario y se guarda al iniciar la compra. Esta versión continúa bloqueando producción.

Productos guarda cambios en Netlify Blobs con prioridad sobre las variables de ese producto. Pausar conserva la demo. El precio nuevo se aplica a compras nuevas y la carpeta nueva se usa también para futuras consultas de compras anteriores. Ajustes personaliza el correo y la confirmación. La configuración se comparte entre las funciones de venta y los avisos de Mercado Pago.

## Verificación opcional en dos pasos

En Ajustes, elegí Activar segundo paso. Escaneá el QR con el autenticador, guardá por separado el código de recuperación y confirmá con los seis dígitos de la app. La configuración vence en diez minutos. Al iniciar sesión, ingresá la clave y luego un código nuevo. Si perdiste el celular, ingresá el código de recuperación en lugar de los seis dígitos. Es de un solo uso, desactiva el segundo paso y permite volver a configurarlo. Para desactivar normalmente usá un código nuevo en Ajustes.

## Prueba independiente de Mercado Pago

En Entregas, Crear prueba de Turnos pide autorización para un correo al Gmail de la tienda. Copiá el enlace y usalo en una ventana privada con el comprador de prueba. Este ensayo no usa el retorno para confirmar ni enviar. Después de aprobar el pago, cerrá el checkout y actualizá Ventas y Entregas. Comprobá el identificador de la prueba, Aviso recibido y Enviado. No reenvíes manualmente antes de verificar la prueba. Si no aparece el aviso, revisá el historial de Webhooks en Mercado Pago. Las simulaciones iniciadas desde la vidriera no envían correo.
