// El navegador conserva referencias, nunca decide si una compra está pagada.
function recordatorios(almacen) {
  const clave = "compras-por-confirmar";
  const valida = ref => typeof ref === "string" &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(ref);
  function ultima() {
    try {
      const ref = almacen().getItem("ultima-compra");
      return valida(ref) ? ref : null;
    } catch { return null; }
  }
  function leer() {
    try {
      const lista = JSON.parse(almacen().getItem(clave));
      if (Array.isArray(lista)) return lista.filter(valida).slice(0, 6);
    } catch {}
    // Migrar la última compra anterior a la incorporación de los avisos.
    return [ultima()].filter(Boolean);
  }
  function guardar(lista) {
    try {
      almacen().setItem(clave, JSON.stringify([...new Set(lista)].slice(0, 6)));
      return true;
    } catch { return false; }
  }
  function recordar(ref, esNueva = false) {
    if (!valida(ref)) return false;
    const lista = leer();
    const ok = guardar([ref, ...lista]);
    try {
      if (esNueva || !ultima()) almacen().setItem("ultima-compra", ref);
    } catch {}
    return ok;
  }
  const quitar = ref => guardar(leer().filter(r => r !== ref));
  async function consultar(ref, verificar) {
    const r = await verificar(ref);
    if (["prueba","refunded","charged_back"].includes(r.estado)) quitar(ref);
    if (r.estado === "approved" && r.descarga && leer().includes(ref)) return r.app;
    return null;
  }
  return { ultima, leer, recordar, quitar, consultar };
}
