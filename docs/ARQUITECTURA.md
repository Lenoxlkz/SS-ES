# Arquitectura de SS·ES

## Principio

La experiencia para el visitante es simple; detrás, un sistema que **recibe,
valida, almacena y publica** cada aporte. Tres piezas, cada una con un papel:

| Pieza | Rol |
| --- | --- |
| **GitHub (repositorio público)** | Base de datos del sitio: código en la raíz, datos de la comunidad en `data/aportes/`. Cada archivo JSON es un aporte con id, contenido y fecha; el historial de Git es el registro versionado. |
| **GitHub Pages** | Publicación: cada push a `main` dispara una compilación y el sitio siempre refleja el último estado del repositorio. |
| **Cloudflare Worker + Turnstile** | Puerta de entrada: valida sesión y contenido, aplica límites anti-spam y confirma el desafío anti-bot antes de escribir en GitHub. |

## Recorrido de un aporte

```
┌────────┐   HTTPS    ┌──────────────┐   API Git   ┌────────┐   build   ┌───────┐
│ Navegador │ ──────→ │ CF Worker    │ ──────────→ │ GitHub │ ────────→ │ Pages │
│ (sitio)   │         │ validación,  │  credencial │  repo  │           │ sitio │
│           │         │ sesión,      │  privada    │        │           │       │
│           │         │ Turnstile,   │  (secreto)  │        │           │       │
│           │         │ límites      │             │        │           │       │
└────────┘            └──────────────┘             └────────┘           └───────┘
```

1. La persona escribe su aporte en el sitio y pulsa **Enviar**.
2. La página envía el contenido al Worker mediante una solicitud HTTPS.
3. El Worker valida el texto y aplica límites para reducir el spam y los
   envíos repetidos.
4. El Worker utiliza una credencial privada para solicitar a GitHub que
   agregue el nuevo registro al repositorio.
5. GitHub guarda el cambio y el flujo de publicación ejecuta una nueva
   compilación de Pages.
6. Una vez publicado el sitio actualizado, el aporte queda disponible para
   que otras personas lo encuentren.

El visitante no necesita una cuenta de GitHub ni conocer el proceso: solo recibe
la confirmación de que su aporte fue enviado y, en 1–3 minutos, lo ve publicado.

## Modelo de datos

### Archivo de aporte — `data/aportes/<id>.json`

```json
{
  "id": "ap-1764240000000-4f8a2c",
  "tipo": "teoria",
  "titulo": "La Primera Pesadilla y el precio de despertar",
  "contenido": "Texto del aporte…",
  "autor": "miguelito",
  "anonimo": false,
  "fecha": "2026-11-27T12:00:00.000Z",
  "caracteres": 1234
}
```

- `id` lo genera el Worker (`ap-<marca de tiempo>-<sufijo aleatorio>`): nunca
  se acepta una ruta del cliente, lo que elimina el riesgo de *path traversal*.
- `tipo` ∈ { teoria, analisis, resena, fanart, glosario, otro }.
- Si `anonimo` es `true`, `autor` es `null` y **no se guarda ninguna cuenta ni
  firma**: la promesa de anonimato se respeta en los datos públicos.
- `fanart` exige al menos un enlace; el cliente convierte las URLs en enlaces
  reales al mostrarlos.

### Manifiesto — `data/aportes/index.json`

```json
{
  "version": 1,
  "actualizada": "2026-11-27T12:00:00.000Z",
  "aportes": [
    { "id": "…", "tipo": "teoria", "titulo": "…", "autor": "…",
      "anonimo": false, "fecha": "…", "caracteres": 1234 }
  ]
}
```

El sitio solo necesita **una** petición al manifiesto para pintar los
«Recientes» (últimos 25) y, al abrir un aporte, pide su JSON individual. El
manifiesto guarda hasta 500 entradas; las más antiguas siguen en el repositorio
aunque salgan del listado.

### Escritura atómica

El Worker usa la API de Git (blobs → árbol → commit → referencia) para crear el
archivo del aporte **y** actualizar el manifiesto en **un solo commit**. Así cada
aporte produce exactamente una compilación de Pages y el historial queda limpio.
Si la rama cambia a la vez (conflicto), reintenta hasta 3 veces con base nueva.

## Seguridad

- **Código y datos separados.** Los envíos solo pueden crear archivos bajo
  `data/aportes/`; jamás tocan el código fuente. La ruta del archivo se genera
  en el servidor.
- **La credencial de GitHub vive solo como secreto de Cloudflare** y el token
  es *fine-grained*, con permiso de escritura limitado a este repositorio.
- **CORS cerrado**: solo el origen del sitio puede llamar a las APIs.
- **Autenticación por cuentas asignadas.** El equipo crea usuarios y
  contraseñas (SHA-256 con sal por usuario, secreto `USERS`); sin
  auto-registro. Las sesiones son tokens firmados con HMAC-SHA256 (`SESSION_SECRET`),
  caducan a las 8 horas y se verifican en cada envío.
- **Anti-spam en capas**: Turnstile, límites por IP (5 aportes/hora,
  10 logins/10 min), límites de tamaño (título 120, contenido 20.000, firma 40),
  tipos acotados y tope de enlaces.
- **XSS blindado por construcción**: el sitio inserta todo contenido de
  usuarios con `textContent` (nunca `innerHTML`); los enlaces se crean como
  elementos con `href` validado a `http(s)`.
- **JSON validado en CI**: un workflow de Actions comprueba en cada push que
  todos los JSON de `data/` parsean y que el manifiesto tiene el esquema
  esperado.
- **Anonimato real**: los aportes anónimos no registran autor ni cuenta en los
  datos públicos.
- **Reglas de contenido**: la página de Aportes y el formulario rechazan
  expresamente capítulos completos, fragmentos extensos de la novela,
  traducciones no autorizadas y copias del trabajo de otros traductores sin
  permiso; el equipo revisa y retira lo que se cuele.

## El futuro: capítulos solo con permiso

Esta arquitectura es la misma que usaría un proyecto con licencia del autor.
Si Guiltythree o su plataforma autorizaran una edición en español (o si el
proyecto entrara en un programa oficial), la estructura del repositorio ya
contempla la carpeta por volumen con capítulos dentro:

```
contenido/volumen-01/cap-0001.md
contenido/volumen-01/cap-0002.md
…
```

Hasta que exista esa autorización, **no se publica contenido de la obra**: el
sitio enlaza la lectura oficial y los aportes son contenido original de fans.
Ese es el equilibrio que hace sostenible al proyecto: la biblioteca crece por
cambios reales en su repositorio, y la obra se apoya donde el autor la publica.
