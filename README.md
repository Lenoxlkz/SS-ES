# SS·ES — Shadow Slave en español

Sitio fan de la comunidad hispanohablante de **Shadow Slave**, la novela web de
fantasía oscura y progresión escrita por **Guiltythree** y publicada en
[Webnovel](https://www.webnovel.com/book/shadow-slave_22196546206090805).

> **Importante — qué es y qué no es este proyecto.** SS·ES es un **proyecto
> independiente de fans**: no está afiliado ni respaldado oficialmente por
> Guiltythree o Webnovel. La reproducción, traducción y distribución de
> *Shadow Slave* están sujetas a los derechos de propiedad intelectual y a las
> autorizaciones correspondientes de sus titulares. SS·ES **no aloja ni
> distribuye capítulos de la obra**: informa sobre ella, reúne a la comunidad
> y **apunta toda la lectura hacia las plataformas oficiales**, que es la forma
> directa de apoyarla. Los aportes de la comunidad son contenido original de
> fans (teorías, análisis, reseñas, glosario, fan art enlazado); expresamente
> no se aceptan capítulos completos, fragmentos extensos de la novela,
> traducciones no autorizadas ni copias del trabajo de otros traductores sin
> permiso. Si eres un titular de derechos o su representante, abre un *Issue*
> en este repositorio y atenderemos cualquier solicitud con prioridad.

## Secciones del sitio

| Página | Contenido |
| --- | --- |
| `index.html` — **Inicio** | Dashboard: presentación del sitio y la obra, cómo funciona la plataforma, últimos 25 aportes y aviso de derechos |
| `obra.html` — **Obra y Autor** | Ficha verificada de la obra (fuentes citadas), sinopsis sin spoilers, el mundo de la novela, el autor Guiltythree, personajes y **glosario de la comunidad** |
| `leer.html` — **Dónde Leer** | Enlaces oficiales: Webnovel web, app y edición impresa de Simon & Schuster; cómo apoyar al autor |
| `aportes.html` — **Aportes** | Formulario para teorías, análisis, reseñas, propuestas de glosario y fan art, con firma o anónimo; el recorrido completo del aporte y las normas |

## Estructura del repositorio

```
SS-ES/
├── index.html               Dashboard (Inicio)
├── obra.html                Obra y Autor + glosario
├── leer.html                Dónde leer oficialmente
├── aportes.html             Aportes de la comunidad
├── 404.html                 Página no encontrada
├── assets/
│   ├── css/styles.css       5 temas de color y todos los componentes
│   ├── js/config.js         Configuración del sitio (URL del Worker, Turnstile)
│   ├── js/app.js            Temas, menú móvil, diálogos
│   ├── js/datos.js          Lectura de la biblioteca de aportes (cliente)
│   ├── js/aportes.js        Sesión, Turnstile y envío al Worker
│   └── img/favicon.svg
├── data/
│   └── aportes/             Biblioteca de aportes (JSON, uno por aporte)
│       └── index.json       Manifiesto de la biblioteca (ordenado de nuevo a viejo)
├── worker/                  Cloudflare Worker de aportes
│   ├── worker.js            Sesión, validación, Turnstile, API de GitHub
│   ├── wrangler.toml        Variables del Worker (repo, rama, CORS)
│   ├── hash-clave.mjs       Generador de cuentas de aporte (secreto USERS)
│   ├── package.json
│   └── README.md            Guía de despliegue paso a paso
├── docs/
│   └── ARQUITECTURA.md      Cómo funciona el sistema completo
└── .github/workflows/       Validación de JSON en cada push
```

**El código y los datos están separados.** Los visitantes aportan contenido;
nunca modifican el código fuente. Todo aporte entra como un archivo JSON nuevo
en `data/aportes/` más una actualización del manifiesto, en un único commit con
su fecha e historial: el repositorio es, a la vez, la base de datos y el
registro versionado de la biblioteca.

## Cómo se publica (GitHub Pages)

1. Se hace push a `main`.
2. GitHub Pages compila el sitio (rama `main`, carpeta raíz).
3. La nueva versión queda en línea en pocos minutos en
   <https://lenoxlkz.github.io/SS-ES/>.

Cada aporte genera exactamente ese flujo: escribir → validar → commit →
republicación. La biblioteca crece mediante cambios reales en su propio
repositorio.

## El sistema de aportes

```
Usuario → Sitio (Pages) → Cloudflare Worker → API de GitHub → repo → Pages
```

1. La persona escribe su aporte en el sitio y pulsa **Enviar**.
2. La página envía el contenido al Worker por HTTPS.
3. El Worker valida la sesión y el texto, aplica límites anti-spam por IP y
   verifica el desafío de **Cloudflare Turnstile**.
4. Con una credencial privada guardada como **secreto en Cloudflare** (nunca
   en el repositorio), el Worker pide a GitHub agregar el registro.
5. GitHub guarda el cambio y la compilación de Pages se ejecuta.
6. El aporte queda disponible para toda la comunidad, firmado o en anónimo.

Los detalles de instalación (token fino de GitHub, Turnstile, cuentas y
contraseñas que el equipo asigna) están en [worker/README.md](worker/README.md).
El diseño técnico completo, en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Temas de la interfaz

El menú de la cabecera permite cambiar entre los cinco temas:

- **Negro y Rojo** (predeterminado)
- **Negro y Dorado**
- **Oscuro**
- **Claro**
- **Verde y Blanco**

La elección se guarda en el navegador y sobrevive entre visitas. El sitio es
responsive (escritorio, tableta y móvil) y respeta `prefers-reduced-motion`.

## Hoja de ruta

- [x] Dashboard, Obra y Autor, Dónde Leer, Aportes
- [x] Cinco temas de color con cambio en vivo
- [x] Worker con sesión, Turnstile, límites anti-spam y commit atómico
- [x] Glosario de la comunidad y fuentes verificadas
- [ ] Activar el Worker y las cuentas de aporte (`worker/README.md`)
- [ ] Ampliar el glosario con propuestas de la comunidad
- [ ] Si algún día hay **autorización del autor** (o un programa oficial de
      traducción): la misma arquitectura está lista para alojar capítulos por
      volumen; hasta entonces, no se publica contenido de la obra.

## Créditos

- *Shadow Slave* y su universo son obra de **Guiltythree** (Barisbi Alborov);
  se publica oficialmente en Webnovel y en edición impresa por Simon &
  Schuster.
- Código del sitio: comunidad SS·ES, licencia MIT ([LICENSE](LICENSE)).
- **Alcance de la licencia MIT**: se aplica al código original de SS·ES. No
  concede permisos sobre *Shadow Slave*, sus personajes, ilustraciones, marcas
  ni otros materiales protegidos.
- **Identidad visual**: el logotipo (media luna) y los recursos gráficos del
  sitio son creaciones originales del proyecto, sin material de terceros.
- Fuentes de información usadas en las páginas: Webnovel, China Daily HK,
  Simon & Schuster, Shadow Slave Wiki (Fandom) y Reddit — citadas con enlace al
  pie de [obra.html](obra.html).
