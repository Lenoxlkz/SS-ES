/* ============================================================
   SS·ES — Script compartido: temas, menú móvil y diálogos
   ============================================================ */

(function () {
  "use strict";

  /* ---------- Temas ---------- */

  var TEMAS = [
    ["negro-rojo", "Negro y Rojo"],
    ["negro-dorado", "Negro y Dorado"],
    ["oscuro", "Oscuro"],
    ["claro", "Claro"],
    ["verde-blanco", "Verde y Blanco"]
  ];
  var CLAVE_TEMA = "sses-tema";
  var TEMA_POR_DEFECTO = "negro-rojo";

  function nombreTema(id) {
    for (var i = 0; i < TEMAS.length; i++) {
      if (TEMAS[i][0] === id) return TEMAS[i][1];
    }
    return TEMAS[0][1];
  }

  function marcarActivo(id) {
    var botones = document.querySelectorAll("[data-tema-bot]");
    for (var i = 0; i < botones.length; i++) {
      botones[i].setAttribute(
        "aria-pressed",
        botones[i].getAttribute("data-tema-bot") === id ? "true" : "false"
      );
    }
    var etiqueta = document.getElementById("temaActual");
    if (etiqueta) etiqueta.textContent = nombreTema(id);
  }

  function aplicarTema(id) {
    if (!nombreTema(id) || TEMAS.every(function (t) { return t[0] !== id; })) {
      id = TEMA_POR_DEFECTO;
    }
    document.documentElement.setAttribute("data-theme", id);
    try { localStorage.setItem(CLAVE_TEMA, id); } catch (e) { /* modo privado */ }
    marcarActivo(id);
  }

  var botonesTema = document.querySelectorAll("[data-tema-bot]");
  for (var i = 0; i < botonesTema.length; i++) {
    botonesTema[i].addEventListener("click", function () {
      aplicarTema(this.getAttribute("data-tema-bot"));
      var menu = document.getElementById("tema");
      if (menu) menu.removeAttribute("open");
    });
  }

  var guardado = null;
  try { guardado = localStorage.getItem(CLAVE_TEMA); } catch (e) { /* sin almacenamiento */ }
  aplicarTema(guardado || TEMA_POR_DEFECTO);

  // Cerrar el menú de temas al hacer clic fuera
  document.addEventListener("click", function (e) {
    var menu = document.getElementById("tema");
    if (menu && menu.hasAttribute("open") && !menu.contains(e.target)) {
      menu.removeAttribute("open");
    }
  });

  /* ---------- Menú móvil ---------- */

  var cabecera = document.getElementById("cabecera");
  var botonMenu = document.getElementById("menuBoton");

  if (cabecera && botonMenu) {
    botonMenu.addEventListener("click", function () {
      var abierto = cabecera.classList.toggle("abierta");
      botonMenu.setAttribute("aria-expanded", abierto ? "true" : "false");
    });

    var enlaces = cabecera.querySelectorAll(".navegacion a");
    for (var j = 0; j < enlaces.length; j++) {
      enlaces[j].addEventListener("click", function () {
        cabecera.classList.remove("abierta");
        botonMenu.setAttribute("aria-expanded", "false");
      });
    }
  }

  /* ---------- Año dinámico del pie ---------- */

  var anio = document.getElementById("anio");
  if (anio) anio.textContent = String(new Date().getFullYear());

  /* ---------- Diálogos: botones de cierre ---------- */

  var cierres = document.querySelectorAll("[data-cerrar-dialogo]");
  for (var k = 0; k < cierres.length; k++) {
    cierres[k].addEventListener("click", function () {
      var dialogo = this.closest("dialog");
      if (dialogo && typeof dialogo.close === "function") dialogo.close();
    });
  }
})();
