/* ============================================================
   SS·ES — Configuración del sitio
   Rellena workerUrl y turnstileSiteKey después de desplegar el
   Cloudflare Worker (ver worker/README.md). Hasta entonces, el
   formulario de aportes se muestra desactivado y el resto del
   sitio funciona con normalidad.
   ============================================================ */

window.SS_ES = {
  // Nombre visible del sitio
  nombre: "SS·ES",

  // Repositorio que alimenta el sitio (se usa para enlaces en el pie)
  repo: "Lenoxlkz/SS-ES",

  // URL pública del sitio en GitHub Pages
  sitioUrl: "https://lenoxlkz.github.io/SS-ES/",

  // URL base del Worker de aportes, SIN barra final.
  // Ejemplo: "https://ss-es-aportes.tu-subdominio.workers.dev"
  // Si queda vacío, el formulario de aportes queda desactivado.
  workerUrl: "",

  // Clave PÚBLICA del widget Turnstile (la secreta va solo en el Worker).
  turnstileSiteKey: "",

  // Cuántos aportes recientes mostrar en el Dashboard
  recientes: 25
};
