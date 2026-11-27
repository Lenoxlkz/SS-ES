/* ============================================================
   SS·ES — Página de aportes: sesión, Turnstile y envío al Worker
   Requiere window.SS_ES.workerUrl configurado; mientras no lo
   esté, el formulario se desactiva con un aviso claro.
   ============================================================ */

(function () {
  "use strict";

  var CFG = window.SS_ES || {};
  var DATOS = window.SS_ES_DATOS || {};
  var CLAVE_SESION = "sses-sesion";

  var formulario = document.getElementById("formAporte");
  var avisoConfig = document.getElementById("avisoConfig");
  var mensaje = document.getElementById("mensajeForm");
  var contador = document.getElementById("contador");
  var areaContenido = document.getElementById("contenido");
  var cajaTurnstile = document.getElementById("turnstileCaja");
  var campoFirma = document.getElementById("firma");

  /* ---------- Estado del sistema ---------- */

  var sistemaActivo = Boolean(CFG.workerUrl);

  if (!sistemaActivo) {
    if (avisoConfig) avisoConfig.hidden = false;
    if (formulario) {
      var entradas = formulario.querySelectorAll("input, textarea, select, button");
      for (var i = 0; i < entradas.length; i++) entradas[i].disabled = true;
    }
  }

  /* ---------- Turnstile ---------- */

  var tokenTurnstile = "";

  function cargarTurnstile() {
    if (!sistemaActivo || !CFG.turnstileSiteKey || !cajaTurnstile) return;
    var script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=ssesTurnstileCargado&render=explicit";
    script.async = true;
    script.defer = true;
    window.ssesTurnstileCargado = function () {
      try {
        window.turnstile.render(cajaTurnstile, {
          sitekey: CFG.turnstileSiteKey,
          callback: function (token) { tokenTurnstile = token; },
          "expired-callback": function () { tokenTurnstile = ""; },
          theme: temaTurnstile()
        });
      } catch (e) { /* el widget se omitirá; el Worker decide si es obligatorio */ }
    };
    document.head.appendChild(script);
  }

  function temaTurnstile() {
    var t = document.documentElement.getAttribute("data-theme");
    return (t === "claro" || t === "verde-blanco") ? "light" : "dark";
  }

  /* ---------- Sesión ---------- */

  function sesion() {
    try {
      var s = JSON.parse(sessionStorage.getItem(CLAVE_SESION) || "null");
      if (s && s.token && s.usuario && (!s.exp || Date.now() < s.exp)) return s;
    } catch (e) { /* sin sesión */ }
    return null;
  }

  function guardarSesion(s) {
    try { sessionStorage.setItem(CLAVE_SESION, JSON.stringify(s)); } catch (e) { /* ignorar */ }
    pintarSesion();
  }

  function cerrarSesion() {
    try { sessionStorage.removeItem(CLAVE_SESION); } catch (e) { /* ignorar */ }
    pintarSesion();
  }

  function pintarSesion() {
    var s = sesion();
    var fila = document.getElementById("sesionFila");
    var chip = document.getElementById("sesionChip");
    var botonLogin = document.getElementById("abrirLogin");
    var botonSalir = document.getElementById("cerrarSesion");

    if (!fila || !chip) return;
    fila.hidden = false;

    if (s) {
      chip.innerHTML = "";
      var texto = document.createElement("span");
      texto.appendChild(document.createTextNode("Sesión iniciada como "));
      var fuerte = document.createElement("strong");
      fuerte.textContent = s.usuario;
      texto.appendChild(fuerte);
      chip.textContent = "";
      chip.appendChild(texto);
      if (campoFirma && !campoFirma.value) campoFirma.value = s.usuario;
      if (botonLogin) botonLogin.hidden = true;
      if (botonSalir) botonSalir.hidden = false;
    } else {
      chip.textContent = "Necesitas iniciar sesión con la cuenta que te asignó el equipo para aportar.";
      if (botonLogin) botonLogin.hidden = false;
      if (botonSalir) botonSalir.hidden = true;
    }
  }

  /* ---------- Diálogo de inicio de sesión ---------- */

  function abrirLogin() {
    var dialogo = document.getElementById("dialogoLogin");
    if (dialogo && typeof dialogo.showModal === "function") dialogo.showModal();
  }

  var botonAbrirLogin = document.getElementById("abrirLogin");
  if (botonAbrirLogin) botonAbrirLogin.addEventListener("click", abrirLogin);

  var botonSalir = document.getElementById("cerrarSesion");
  if (botonSalir) botonSalir.addEventListener("click", cerrarSesion);

  var formLogin = document.getElementById("formLogin");
  if (formLogin) {
    formLogin.addEventListener("submit", async function (evento) {
      evento.preventDefault();
      var avisoLogin = document.getElementById("mensajeLogin");
      var boton = formLogin.querySelector("button[type=submit]");
      var usuario = document.getElementById("loginUsuario");
      var clave = document.getElementById("loginClave");

      if (!sistemaActivo) return;
      if (avisoLogin) avisoLogin.hidden = true;
      if (boton) boton.disabled = true;

      try {
        var respuesta = await fetch(CFG.workerUrl + "/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            usuario: usuario ? usuario.value.trim() : "",
            clave: clave ? clave.value : ""
          })
        });
        var datos = await respuesta.json().catch(function () { return {}; });

        if (!respuesta.ok) {
          if (avisoLogin) {
            avisoLogin.textContent = datos.error || "No se pudo iniciar sesión. Revisa tus datos.";
            avisoLogin.hidden = false;
          }
          return;
        }

        guardarSesion({
          usuario: datos.usuario,
          token: datos.token,
          exp: datos.exp || 0
        });
        var dialogo = document.getElementById("dialogoLogin");
        if (dialogo && typeof dialogo.close === "function") dialogo.close();
        if (clave) clave.value = "";
        mostrarMensaje("ok", "Sesión iniciada como " + datos.usuario + ". Ya puedes enviar tu aporte.");
      } catch (error) {
        if (avisoLogin) {
          avisoLogin.textContent = "No hay conexión con el servidor de aportes. Inténtalo más tarde.";
          avisoLogin.hidden = false;
        }
      } finally {
        if (boton) boton.disabled = false;
      }
    });
  }

  /* ---------- Contador de caracteres ---------- */

  function actualizarContador() {
    if (!areaContenido || !contador) return;
    contador.textContent = areaContenido.value.length + " / 20.000 caracteres";
  }
  if (areaContenido) {
    areaContenido.addEventListener("input", actualizarContador);
    actualizarContador();
  }

  /* ---------- Envío del aporte ---------- */

  function mostrarMensaje(tipo, texto) {
    if (!mensaje) return;
    mensaje.textContent = texto;
    mensaje.className = "mensaje " + (tipo === "ok" ? "mensaje-ok" : "mensaje-error");
    mensaje.hidden = false;
  }

  if (formulario) {
    formulario.addEventListener("submit", async function (evento) {
      evento.preventDefault();
      if (!sistemaActivo) {
        mostrarMensaje("error", "El sistema de aportes todavía no está activo. Vuelve pronto.");
        return;
      }

      var s = sesion();
      if (!s) {
        abrirLogin();
        return;
      }

      var tipo = document.getElementById("tipo");
      var titulo = document.getElementById("titulo");
      var contenido = areaContenido ? areaContenido.value.trim() : "";
      var firma = campoFirma ? campoFirma.value.trim() : "";
      var anonimo = document.getElementById("anonimo");
      var original = document.getElementById("original");
      var boton = formulario.querySelector("button[type=submit]");

      if (contenido.length < 40) {
        mostrarMensaje("error", "El contenido del aporte es demasiado corto (mínimo 40 caracteres).");
        return;
      }
      if (original && !original.checked) {
        mostrarMensaje("error", "Debes confirmar que el contenido es tuyo o que tienes permiso para publicarlo.");
        return;
      }

      if (boton) boton.disabled = true;
      if (mensaje) mensaje.hidden = true;

      try {
        var respuesta = await fetch(CFG.workerUrl + "/api/aporte", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + s.token
          },
          body: JSON.stringify({
            tipo: tipo ? tipo.value : "otro",
            titulo: titulo ? titulo.value.trim() : "",
            contenido: contenido,
            firma: firma,
            anonimo: Boolean(anonimo && anonimo.checked),
            turnstileToken: tokenTurnstile
          })
        });

        var datos = await respuesta.json().catch(function () { return {}; });

        if (respuesta.status === 401) {
          cerrarSesion();
          mostrarMensaje("error", "Tu sesión caducó. Inicia sesión de nuevo para enviar el aporte.");
          abrirLogin();
          return;
        }
        if (respuesta.status === 429) {
          mostrarMensaje("error", datos.error || "Has enviado demasiados aportes seguidos. Espera un rato antes de volver a intentarlo.");
          return;
        }
        if (!respuesta.ok) {
          mostrarMensaje("error", datos.error || "No se pudo enviar el aporte. Inténtalo de nuevo.");
          return;
        }

        if (formulario) formulario.reset();
        tokenTurnstile = "";
        if (areaContenido) actualizarContador();
        pintarSesion();
        mostrarMensaje(
          "ok",
          "¡Aporte recibido! " + (datos.mensaje || "") +
          " Aparecerá en el sitio en 1–3 minutos, cuando GitHub Pages termine de republicar."
        );
        if (DATOS.renderRecientes) {
          var lista = document.getElementById("recientes");
          if (lista) DATOS.renderRecientes(lista);
        }
      } catch (error) {
        mostrarMensaje("error", "No hay conexión con el servidor de aportes. Inténtalo más tarde.");
      } finally {
        if (boton) boton.disabled = false;
      }
    });
  }

  /* ---------- Arranque ---------- */

  pintarSesion();
  cargarTurnstile();

  var listaRecientes = document.getElementById("recientes");
  if (listaRecientes && DATOS.renderRecientes) DATOS.renderRecientes(listaRecientes);
})();
