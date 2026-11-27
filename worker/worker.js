/**
 * ============================================================
 * SS·ES — Cloudflare Worker de aportes
 * ============================================================
 *
 * Arquitectura (espejo de docs/ARQUITECTURA.md):
 *   sitio (GitHub Pages) → este Worker → API de GitHub → Pages
 *
 * Endpoints:
 *   GET  /api/health   — estado del servicio y de su configuración
 *   POST /api/login    — inicia sesión con una cuenta asignada por el equipo
 *   POST /api/aporte   — recibe un aporte autenticado y lo guarda en GitHub
 *   GET  /api/aportes  — devuelve el manifiesto de aportes (caché corta)
 *
 * Secretos requeridos (configurar con `wrangler secret put <NOMBRE>`):
 *   GH_TOKEN          token fino de GitHub con escritura de "Contents" solo en SS-ES
 *   GH_REPO           "usuario/SS-ES" (puede ir como [vars] en wrangler.toml)
 *   SESSION_SECRET    cadena aleatoria para firmar las sesiones
 *   TURNSTILE_SECRET  clave secreta del widget Turnstile (opcional pero recomendado)
 *   USERS             JSON {"users":[{"u","s","h"},...]} generado con hash-clave.mjs
 *
 * Este Worker NUNCA expone el token de GitHub al cliente: toda escritura
 * contra el repositorio ocurre aquí dentro.
 */

const TIPOS_VALIDOS = ["teoria", "analisis", "resena", "fanart", "glosario", "otro"];
const LIMITES = {
  titulo: 120,
  firma: 40,
  contenido: 20000,
  contenidoMin: 40,
  maxEnlaces: 12,
  maxAportesPorHora: 5,
  maxLoginsPor10min: 10,
  maxAportesEnManifest: 500,
  duracionSesionMs: 8 * 60 * 60 * 1000 // 8 horas
};

/* ---------------- utilidades básicas ---------------- */

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extra }
  });
}

function cabecerasCors(env, request) {
  const origen = request.headers.get("Origin") || "";
  // Si ALLOWED_ORIGIN está definido, solo ese origen puede llamar al Worker.
  // Si está vacío (modo pruebas), se refleja el origen de la petición.
  const permitido = env.ALLOWED_ORIGIN
    ? (origen === env.ALLOWED_ORIGIN ? origen : "")
    : origen;
  const h = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
  if (permitido) h["Access-Control-Allow-Origin"] = permitido;
  return h;
}

function ipDe(request) {
  return (
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "desconocida"
  );
}

function base64urlBytes(bytes) {
  let binario = "";
  const paso = 0x8000;
  for (let i = 0; i < bytes.length; i += paso) {
    binario += String.fromCharCode.apply(null, bytes.subarray(i, i + paso));
  }
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64urlTexto(texto) {
  return base64urlBytes(new TextEncoder().encode(texto));
}

function decodificarBase64url(texto) {
  const normalizado = texto.replace(/-/g, "+").replace(/_/g, "/");
  const relleno = (4 - (normalizado.length % 4)) % 4;
  const binario = atob(normalizado + "=".repeat(relleno));
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function sha256Hex(texto) {
  const digesto = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(digesto)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function bytesABase64(bytes) {
  let binario = "";
  const paso = 0x8000;
  for (let i = 0; i < bytes.length; i += paso) {
    binario += String.fromCharCode.apply(null, bytes.subarray(i, i + paso));
  }
  return btoa(binario);
}

function comparacionSegura(a, b) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/* ---------------- límites por IP (anti-spam) ---------------- */

// Mapa en memoria: suficiente como primera barrera y se reinicia con cada
// despliegue. Para límites persistentes se puede migrar a KV (ver README).
const limitador = new Map();

function registrarYVerificar(ip, cubo, maximo, ventanaMs) {
  const clave = `${ip}:${cubo}`;
  const ahora = Date.now();
  const marcas = (limitador.get(clave) || []).filter(t => ahora - t < ventanaMs);
  if (marcas.length >= maximo) {
    limitador.set(clave, marcas);
    return false;
  }
  marcas.push(ahora);
  limitador.set(clave, marcas);
  // Limpieza oportunista
  if (limitador.size > 5000) {
    for (const [k, v] of limitador) {
      if (v.every(t => ahora - t > ventanaMs)) limitador.delete(k);
    }
  }
  return true;
}

/* ---------------- sesiones (HMAC firmado) ---------------- */

async function hmacHex(env, mensaje) {
  const clave = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(env.SESSION_SECRET || ""),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const firma = await crypto.subtle.sign("HMAC", clave, new TextEncoder().encode(mensaje));
  return base64urlBytes(new Uint8Array(firma));
}

async function crearToken(env, usuario) {
  const exp = Date.now() + LIMITES.duracionSesionMs;
  const carga = base64urlTexto(JSON.stringify({ u: usuario, exp }));
  const firma = await hmacHex(env, carga);
  return { token: `${carga}.${firma}`, exp };
}

async function verificarToken(env, token) {
  if (!token || !token.includes(".")) return null;
  const [carga, firma] = token.split(".");
  const esperada = await hmacHex(env, carga);
  if (!comparacionSegura(firma, esperada)) return null;
  try {
    const datos = JSON.parse(decodificarBase64url(carga));
    if (!datos.u || !datos.exp || Date.now() > datos.exp) return null;
    return { usuario: datos.u, exp: datos.exp };
  } catch (e) {
    return null;
  }
}

async function sesionDe(request, env) {
  const autorizacion = request.headers.get("Authorization") || "";
  const m = autorizacion.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  return await verificarToken(env, m[1].trim());
}

/* ---------------- usuarios asignados por el equipo ---------------- */

async function verificarCredenciales(env, usuario, clave) {
  if (!env.USERS) return null;
  let config;
  try { config = JSON.parse(env.USERS); } catch (e) { return null; }
  const usuarios = Array.isArray(config.users) ? config.users : [];
  const entrada = usuarios.find(u => u && u.u === usuario);
  if (!entrada) return null;
  const hashCalculado = await sha256Hex(`${entrada.s || ""}:${clave || ""}`);
  if (!comparacionSegura(hashCalculado, entrada.h || "")) return null;
  return usuario;
}

/* ---------------- Cloudflare Turnstile ---------------- */

async function verificarTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true; // sin widget configurado: no se exige
  if (!token) return false;
  const cuerpo = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
  if (ip) cuerpo.set("remoteip", ip);
  try {
    const respuesta = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: cuerpo
    });
    const datos = await respuesta.json();
    return Boolean(datos && datos.success);
  } catch (e) {
    return false;
  }
}

/* ---------------- GitHub (escritura en el repo) ---------------- */

function cabecerasGH(env) {
  return {
    "Authorization": `Bearer ${env.GH_TOKEN}`,
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ss-es-aportes",
    "Content-Type": "application/json"
  };
}

async function gh(env, ruta, opciones = {}) {
  const respuesta = await fetch(`https://api.github.com${ruta}`, {
    ...opciones,
    headers: { ...cabecerasGH(env), ...(opciones.headers || {}) }
  });
  let cuerpo = null;
  try { cuerpo = await respuesta.json(); } catch (e) { /* 204 u otro cuerpo vacío */ }
  return { ok: respuesta.ok, status: respuesta.status, cuerpo };
}

async function leerManifest(env) {
  const r = await gh(env, `/repos/${env.GH_REPO}/contents/data/aportes/index.json?ref=${env.GH_BRANCH || "main"}`);
  if (r.ok && r.cuerpo && r.cuerpo.content) {
    try {
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(r.cuerpo.content.replace(/\s/g, "")), c => c.charCodeAt(0))));
    } catch (e) { /* manifiesto dañado: se regenera */ }
  }
  return { version: 1, actualizada: "", aportes: [] };
}

/**
 * Guarda el aporte como data/aportes/<id>.json y actualiza el manifiesto
 * en UN solo commit (una sola compilación de Pages). Reintenta ante
 * conflictos si alguien más escribió en la rama a la vez.
 */
async function commitAporte(env, aporte, id) {
  const rama = env.GH_BRANCH || "main";
  const rutaArchivo = `data/aportes/${id}.json`;
  const rutaManifest = "data/aportes/index.json";
  const contenidoArchivo = JSON.stringify(aporte, null, 2) + "\n";
  const ahora = new Date().toISOString();

  for (let intento = 1; intento <= 3; intento++) {
    const ref = await gh(env, `/repos/${env.GH_REPO}/git/ref/heads/${rama}`);
    if (!ref.ok) throw new Error(`No se pudo leer la rama ${rama} (HTTP ${ref.status}).`);
    const shaCommit = ref.cuerpo.object.sha;

    const commit = await gh(env, `/repos/${env.GH_REPO}/git/commits/${shaCommit}`);
    if (!commit.ok) throw new Error(`No se pudo leer el commit base (HTTP ${commit.status}).`);
    const shaArbolBase = commit.cuerpo.tree.sha;

    const manifestPrevio = await leerManifest(env);
    const entrada = {
      id: aporte.id,
      tipo: aporte.tipo,
      titulo: aporte.titulo,
      autor: aporte.autor,
      anonimo: aporte.anonimo,
      fecha: aporte.fecha,
      caracteres: aporte.caracteres
    };
    const manifestNuevo = {
      version: 1,
      actualizada: ahora,
      aportes: [entrada, ...(manifestPrevio.aportes || [])].slice(0, LIMITES.maxAportesEnManifest)
    };

    const blob1 = await gh(env, `/repos/${env.GH_REPO}/git/blobs`, {
      method: "POST",
      body: JSON.stringify({ content: bytesABase64(new TextEncoder().encode(contenidoArchivo)), encoding: "base64" })
    });
    if (!blob1.ok) throw new Error(`No se pudo crear el blob del aporte (HTTP ${blob1.status}).`);

    const blob2 = await gh(env, `/repos/${env.GH_REPO}/git/blobs`, {
      method: "POST",
      body: JSON.stringify({ content: bytesABase64(new TextEncoder().encode(JSON.stringify(manifestNuevo, null, 2) + "\n")), encoding: "base64" })
    });
    if (!blob2.ok) throw new Error(`No se pudo crear el blob del manifiesto (HTTP ${blob2.status}).`);

    const arbol = await gh(env, `/repos/${env.GH_REPO}/git/trees`, {
      method: "POST",
      body: JSON.stringify({
        base_tree: shaArbolBase,
        tree: [
          { path: rutaArchivo, mode: "100644", type: "blob", sha: blob1.cuerpo.sha },
          { path: rutaManifest, mode: "100644", type: "blob", sha: blob2.cuerpo.sha }
        ]
      })
    });
    if (!arbol.ok) throw new Error(`No se pudo crear el árbol (HTTP ${arbol.status}).`);

    const nuevoCommit = await gh(env, `/repos/${env.GH_REPO}/git/commits`, {
      method: "POST",
      body: JSON.stringify({
        message: `aporte: ${aporte.titulo} (${id})`,
        tree: arbol.cuerpo.sha,
        parents: [shaCommit]
      })
    });
    if (!nuevoCommit.ok) throw new Error(`No se pudo crear el commit (HTTP ${nuevoCommit.status}).`);

    const actualizacion = await gh(env, `/repos/${env.GH_REPO}/git/refs/heads/${rama}`, {
      method: "PATCH",
      body: JSON.stringify({ sha: nuevoCommit.cuerpo.sha, force: false })
    });

    if (actualizacion.ok) {
      return {
        id,
        commit: nuevoCommit.cuerpo.html_url,
        mensaje: "Guardado en el repositorio. El sitio se republicará en 1–3 minutos."
      };
    }

    // Conflicto: la rama cambió mientras escribíamos. Reintentar con base nueva.
    if (intento === 3) throw new Error("El repositorio cambió durante el guardado; inténtalo de nuevo.");
  }
  throw new Error("No se pudo guardar el aporte tras varios intentos.");
}

/* ---------------- saneamiento y validación ---------------- */

function limpiarTexto(texto, maximo) {
  return String(texto === undefined || texto === null ? "" : texto)
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maximo);
}

function contarEnlaces(texto) {
  const coincidencias = String(texto).match(/https?:\/\//g);
  return coincidencias ? coincidencias.length : 0;
}

function validarAporte(cuerpo) {
  const tipo = String(cuerpo.tipo || "").trim();
  const titulo = limpiarTexto(cuerpo.titulo, LIMITES.titulo);
  const contenido = limpiarTexto(cuerpo.contenido, LIMITES.contenido);
  const firma = limpiarTexto(cuerpo.firma, LIMITES.firma);
  const anonimo = Boolean(cuerpo.anonimo);

  if (!TIPOS_VALIDOS.includes(tipo)) return { error: "El tipo de aporte no es válido." };
  if (titulo.length < 4) return { error: "El título es demasiado corto (mínimo 4 caracteres)." };
  if (contenido.length < LIMITES.contenidoMin) return { error: `El contenido es demasiado corto (mínimo ${LIMITES.contenidoMin} caracteres).` };
  if (contarEnlaces(contenido) > LIMITES.maxEnlaces) return { error: "Demasiados enlaces en el contenido." };
  if (tipo === "fanart" && !/https?:\/\//.test(contenido)) {
    return { error: "Los fan art deben incluir el enlace a la publicación original." };
  }
  return { tipo, titulo, contenido, firma, anonimo };
}

/* ---------------- enrutamiento ---------------- */

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const ruta = url.pathname;
    const cors = cabecerasCors(env, request);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    try {
      // ---- Estado del servicio ----
      if (ruta === "/api/health" && request.method === "GET") {
        return json({
          ok: true,
          servicio: "ss-es-aportes",
          configuracion: {
            repo: Boolean(env.GH_REPO),
            token: Boolean(env.GH_TOKEN),
            usuarios: Boolean(env.USERS),
            sesion: Boolean(env.SESSION_SECRET),
            turnstile: Boolean(env.TURNSTILE_SECRET)
          }
        }, 200, cors);
      }

      // ---- Inicio de sesión ----
      if (ruta === "/api/login" && request.method === "POST") {
        const ip = ipDe(request);
        if (!registrarYVerificar(ip, "login", LIMITES.maxLoginsPor10min, 10 * 60 * 1000)) {
          return json({ error: "Demasiados intentos de inicio de sesión. Espera unos minutos." }, 429, cors);
        }
        if (!env.USERS || !env.SESSION_SECRET) {
          return json({ error: "El sistema de cuentas no está configurado todavía." }, 503, cors);
        }
        const cuerpo = await request.json().catch(() => ({}));
        const usuario = limpiarTexto(cuerpo.usuario, 40);
        const clave = String(cuerpo.clave || "").slice(0, 200);
        const valido = await verificarCredenciales(env, usuario, clave);
        if (!valido) {
          return json({ error: "Usuario o contraseña incorrectos." }, 401, cors);
        }
        const sesion = await crearToken(env, valido);
        return json({ ok: true, usuario: valido, token: sesion.token, exp: sesion.exp }, 200, cors);
      }

      // ---- Envío de aporte ----
      if (ruta === "/api/aporte" && request.method === "POST") {
        if (!env.GH_TOKEN || !env.GH_REPO) {
          return json({ error: "El servidor no tiene la credencial de GitHub configurada." }, 503, cors);
        }
        const ip = ipDe(request);
        if (!registrarYVerificar(ip, "aporte", LIMITES.maxAportesPorHora, 60 * 60 * 1000)) {
          return json({ error: "Has alcanzado el límite de 5 aportes por hora. Vuelve más tarde." }, 429, cors);
        }

        const sesion = await sesionDe(request, env);
        if (!sesion) {
          return json({ error: "Sesión no válida o caducada. Inicia sesión de nuevo." }, 401, cors);
        }

        const longitud = Number(request.headers.get("Content-Length") || 0);
        if (longitud > LIMITES.contenido + 4000) {
          return json({ error: "El envío es demasiado grande." }, 413, cors);
        }

        const cuerpo = await request.json().catch(() => null);
        if (!cuerpo) return json({ error: "El cuerpo de la solicitud no es válido." }, 400, cors);

        const validado = validarAporte(cuerpo);
        if (validado.error) return json({ error: validado.error }, 400, cors);

        if (!(await verificarTurnstile(env, cuerpo.turnstileToken || "", ip))) {
          return json({ error: "La verificación anti-bot falló. Recarga la página e inténtalo de nuevo." }, 403, cors);
        }

        const id = `ap-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
        const aporte = {
          id,
          tipo: validado.tipo,
          titulo: validado.titulo,
          contenido: validado.contenido,
          // En anónimo no se guarda ni firma ni cuenta: la promesa de anonimato se respeta en los datos públicos.
          autor: validado.anonimo ? null : (validado.firma || sesion.usuario),
          anonimo: validado.anonimo,
          fecha: new Date().toISOString(),
          caracteres: validado.contenido.length
        };

        const resultado = await commitAporte(env, aporte, id);
        return json({ ok: true, ...resultado }, 200, cors);
      }

      // ---- Manifiesto de aportes (proxy con caché corta) ----
      if (ruta === "/api/aportes" && request.method === "GET") {
        if (!env.GH_REPO) return json({ error: "Servicio no configurado." }, 503, cors);
        const respuesta = await fetch(
          `https://raw.githubusercontent.com/${env.GH_REPO}/${env.GH_BRANCH || "main"}/data/aportes/index.json`,
          { headers: { "User-Agent": "ss-es-aportes" } }
        );
        if (!respuesta.ok) return json({ error: "No se pudo leer el manifiesto." }, 502, cors);
        return new Response(await respuesta.text(), {
          status: 200,
          headers: {
            ...cors,
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=60"
          }
        });
      }

      // ---- Raíz: mini-descripción ----
      if (ruta === "/" && request.method === "GET") {
        return json({
          nombre: "SS·ES — Worker de aportes",
          endpoints: ["/api/health", "/api/login", "/api/aporte", "/api/aportes"],
          documentacion: "https://github.com/Lenoxlkz/SS-ES"
        }, 200, cors);
      }

      return json({ error: "Ruta no encontrada." }, 404, cors);
    } catch (error) {
      console.error("Error del Worker:", error && error.message);
      return json({ error: "Error interno del servidor. Inténtalo más tarde." }, 500, cors);
    }
  }
};
