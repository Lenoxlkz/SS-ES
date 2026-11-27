/* ============================================================
   SS·ES — Carga y render de aportes (cliente)
   Los aportes viven como archivos JSON en data/aportes/ y el
   índice en data/aportes/index.json. El Worker los crea; aquí
   solo se leen. Todo el contenido se inserta con textContent
   (nunca innerHTML) para blindar frente a XSS.
   ============================================================ */

(function () {
  "use strict";

  var CFG = window.SS_ES || {};

  var NOMBRES_TIPO = {
    teoria: "Teoría",
    analisis: "Análisis",
    resena: "Reseña",
    fanart: "Fan art",
    glosario: "Glosario",
    anuncio: "Anuncio",
    otro: "Otro"
  };

  function fechaLegible(iso) {
    try {
      return new Date(iso).toLocaleDateString("es-ES", {
        day: "numeric", month: "long", year: "numeric"
      });
    } catch (e) {
      return String(iso || "");
    }
  }

  function autorVisible(aporte) {
    if (aporte.anonimo) return "Anónimo";
    return aporte.autor || "Anónimo";
  }

  async function cargarManifest() {
    var respuesta = await fetch("data/aportes/index.json?t=" + Date.now(), { cache: "no-store" });
    if (!respuesta.ok) throw new Error("HTTP " + respuesta.status);
    return await respuesta.json();
  }

  /* Convierte URLs http(s) de un texto en enlaces reales, sin usar
     innerHTML con contenido ajeno: solo se crean <a> con href
     controlado y textContent. */
  function textoConEnlaces(texto, destino) {
    var partes = String(texto).split(/(https?:\/\/[^\s)<>"']+)/g);
    for (var i = 0; i < partes.length; i++) {
      var parte = partes[i];
      if (/^https?:\/\//.test(parte)) {
        var a = document.createElement("a");
        a.href = parte;
        a.textContent = parte;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        destino.appendChild(a);
      } else if (parte) {
        destino.appendChild(document.createTextNode(parte));
      }
    }
  }

  /* ---------- Visor de un aporte (modal) ---------- */

  var dialogoVisor = null;

  function asegurarDialogo() {
    if (dialogoVisor) return dialogoVisor;
    dialogoVisor = document.getElementById("visorAporte");
    return dialogoVisor;
  }

  async function abrirAporte(id) {
    var dialogo = asegurarDialogo();
    if (!dialogo || typeof dialogo.showModal !== "function") return;

    var titulo = document.getElementById("visorTitulo");
    var meta = document.getElementById("visorMeta");
    var texto = document.getElementById("visorTexto");
    var estado = document.getElementById("visorEstado");
    var contenido = document.getElementById("visorContenido");

    if (titulo) titulo.textContent = "Aporte";
    if (meta) meta.textContent = "";
    if (texto) { texto.textContent = ""; texto.hidden = true; }
    if (estado) { estado.textContent = "Cargando aporte…"; estado.hidden = false; }

    if (typeof dialogo.showModal === "function") dialogo.showModal();

    try {
      var respuesta = await fetch("data/aportes/" + encodeURIComponent(id) + ".json?t=" + Date.now(), { cache: "no-store" });
      if (!respuesta.ok) throw new Error("HTTP " + respuesta.status);
      var aporte = await respuesta.json();

      if (titulo) titulo.textContent = aporte.titulo || "(sin título)";
      if (meta) {
        meta.textContent = (NOMBRES_TIPO[aporte.tipo] || "Aporte") +
          " · " + fechaLegible(aporte.fecha) +
          " · " + autorVisible(aporte);
      }
      if (texto) {
        texto.textContent = "";
        textoConEnlaces(String(aporte.contenido || ""), texto);
        texto.hidden = false;
      }
      if (estado) estado.hidden = true;
    } catch (error) {
      if (estado) {
        estado.textContent = "No se pudo cargar este aporte. Revisa tu conexión e inténtalo de nuevo.";
        estado.hidden = false;
      }
    }
  }

  /* ---------- Tarjetas y listados ---------- */

  function crearTarjeta(aporte) {
    var articulo = document.createElement("article");
    articulo.className = "tarjeta aporte-tarjeta";

    var etiqueta = document.createElement("span");
    etiqueta.className = "etiqueta";
    etiqueta.textContent = NOMBRES_TIPO[aporte.tipo] || "Aporte";
    articulo.appendChild(etiqueta);

    var titulo = document.createElement("h3");
    titulo.textContent = aporte.titulo || "(sin título)";
    articulo.appendChild(titulo);

    var meta = document.createElement("p");
    meta.className = "aporte-meta";
    meta.textContent = fechaLegible(aporte.fecha) + " · " + autorVisible(aporte);
    articulo.appendChild(meta);

    var boton = document.createElement("button");
    boton.type = "button";
    boton.className = "boton-sec boton-mini";
    boton.textContent = "Leer";
    boton.addEventListener("click", function () { abrirAporte(aporte.id); });
    articulo.appendChild(boton);

    return articulo;
  }

  function estadoVacio(mensaje) {
    var div = document.createElement("div");
    div.className = "estado";
    div.textContent = mensaje;
    return div;
  }

  async function renderRecientes(contenedor, cantidad) {
    if (!contenedor) return;
    var n = cantidad || CFG.recientes || 25;
    contenedor.textContent = "";
    contenedor.appendChild(estadoVacio("Cargando aportes…"));

    try {
      var manifest = await cargarManifest();
      var lista = (manifest.aportes || []).slice(0, n);
      contenedor.textContent = "";

      if (!lista.length) {
        contenedor.appendChild(estadoVacio(
          "Todavía no hay aportes publicados. Cuando la comunidad empiece a aportar, aparecerán aquí."
        ));
        return;
      }
      for (var i = 0; i < lista.length; i++) {
        contenedor.appendChild(crearTarjeta(lista[i]));
      }
    } catch (error) {
      contenedor.textContent = "";
      contenedor.appendChild(estadoVacio(
        "No se pudieron cargar los aportes en este momento. Vuelve a intentarlo en unos segundos."
      ));
    }
  }

  window.SS_ES_DATOS = {
    cargarManifest: cargarManifest,
    renderRecientes: renderRecientes,
    abrirAporte: abrirAporte,
    fechaLegible: fechaLegible,
    NOMBRES_TIPO: NOMBRES_TIPO
  };
})();
