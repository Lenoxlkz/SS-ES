# Worker de aportes — guía de despliegue

Este Worker recibe los aportes del sitio, valida sesión y contenido, verifica
Cloudflare Turnstile y guarda cada aporte en el repositorio `Lenoxlkz/SS-ES`
mediante la API de GitHub. Un solo commit = una sola republicación de Pages.

## 0. Requisitos

- Una cuenta de Cloudflare (el plan gratuito alcanza de sobra).
- Node.js 18+ y npm en tu equipo.
- Un token de GitHub **fino** (*fine-grained*): permiso **Contents → Read and
  write**, restringido al repositorio `Lenoxlkz/SS-ES`, con expiración corta.
  Créalo en github.com → Settings → Developer settings → Fine-grained tokens.
  **No uses un token clásico ni uno con permisos de administrador.**

## 1. Instalar herramientas

```bash
cd worker
npm install            # instala wrangler como devDependency
npx wrangler login     # abre el navegador para conectar tu cuenta de Cloudflare
```

## 2. Crear el widget de Turnstile

1. Panel de Cloudflare → **Turnstile** → *Add site*.
2. Dominio: `lenoxlkz.github.io` (y, más adelante, tu dominio propio si lo hay).
3. Copia la **clave del sitio** (Site Key, pública) y la **clave secreta**
   (Secret Key). La pública va en el sitio; la secreta, solo en el Worker.

## 3. Configurar los secretos

```bash
# Token de GitHub fino (Contents: Read and write, solo SS-ES)
npx wrangler secret put GH_TOKEN

# Cadena aleatoria para firmar las sesiones (genera una nueva):
openssl rand -hex 32
npx wrangler secret put SESSION_SECRET

# Clave secreta de Turnstile (paso 2)
npx wrangler secret put TURNSTILE_SECRET

# Cuentas de aporte (los usuarios y contraseñas que el equipo asigna).
# Genera el JSON con el script incluido y pégalo cuando lo pida wrangler:
node hash-clave.mjs miguelito "SuClaveSegura1" lucia "OtraClave2"
npx wrangler secret put USERS
```

> Las contraseñas se guardan como SHA-256 con sal aleatoria individual.
> Para añadir o quitar cuentas, regenera el JSON completo y vuelve a hacer
> `wrangler secret put USERS` (y después `npx wrangler deploy`, si wrangler no
> lo aplica solo).

`GH_REPO`, `GH_BRANCH` y `ALLOWED_ORIGIN` ya están fijados como variables en
`wrangler.toml` (repositorio, rama y origen permitido para CORS).

## 4. Desplegar

```bash
npx wrangler deploy
```

Al terminar, wrangler imprime la URL del Worker, por ejemplo:
`https://ss-es-aportes.<tu-subdominio>.workers.dev`

## 5. Conectar el sitio al Worker

Edita `assets/js/config.js` en el repositorio del sitio:

```js
workerUrl: "https://ss-es-aportes.<tu-subdominio>.workers.dev",
turnstileSiteKey: "<Site Key de Turnstile>",
```

Haz commit y push: GitHub Pages republica el sitio con el formulario activo.

## 6. Probar todo

```bash
# Estado del servicio (debe responder ok:true y las banderas de configuración)
curl https://ss-es-aportes.<tu-subdominio>.workers.dev/api/health

# Inicio de sesión con una cuenta creada en el paso 3
curl -X POST https://ss-es-aportes.<tu-subdominio>.workers.dev/api/login \
  -H "Content-Type: application/json" \
  -d '{"usuario":"miguelito","clave":"SuClaveSegura1"}'

# Envío de un aporte de prueba con el token recibido
curl -X POST https://ss-es-aportes.<tu-subdominio>.workers.dev/api/aporte \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{"tipo":"otro","titulo":"Prueba del sistema","contenido":"Este es un aporte de prueba del sistema de la comunidad SS-ES.","anonimo":true}'
```

Después de 1–3 minutos, el aporte debe aparecer en el sitio (Dashboard y
Aportes) y en `data/aportes/` del repositorio.

## Notas de seguridad y límites

- **El token de GitHub nunca sale del Worker**: vive solo como secreto de
  Cloudflare y solo puede escribir en `SS-ES`. Los visitantes no tocan el
  código del sitio, solo la carpeta `data/`.
- **CORS cerrado**: solo el origen fijado en `ALLOWED_ORIGIN` puede llamar a
  las APIs del Worker.
- **Límites anti-spam** (en memoria, por IP): 10 intentos de inicio de sesión
  por 10 minutos y 5 aportes por hora. Añaden Turnstile, validación de
  tamaños y de tipos. Si un día necesitas límites persistentes entre
  instancias, migra `registrarYVerificar` a Cloudflare KV.
- **Sesiones firmadas con HMAC-SHA256** y caducidad de 8 horas; el Worker no
  almacena contraseñas en claro (SHA-256 con sal por usuario).
- **Anonimato real**: si el aporte se marca anónimo, el JSON público no
  contiene firma ni cuenta; la promesa de anonimato se respeta en los datos.
- Si algún día se publica la obra con **autorización del autor**, el mismo
  mecanismo está listo para gestionar capítulos; hasta entonces, los aportes
  son solo contenido original de fans.
