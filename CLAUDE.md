# Grupo Tenis SHA — Handoff para Claude Code

> Leé este archivo completo antes de tocar nada. Es la fuente de verdad del proyecto. Responder a Aleja en español rioplatense, sintético, con crítica/pushback cuando convenga; preguntar antes de analizar o cambiar reglas; entregar cosas terminadas.

## 0. INSTRUCCIONES DE ALEJA (obligatorias)
1. **Producción queda congelada** con el link actual (Versión 3, 30/11/2026 23:15). NO se toca, NO se redespliega, NO se corren resets ni sorteos de prueba contra ella.
2. **Todo lo nuevo va en un link aparte, de desarrollo y pruebas.** Recomendación técnica: crear un **proyecto Apps Script separado** (copia del código) con su propio deployment y sus propios datos. Un segundo *deployment* dentro del mismo proyecto NO sirve: comparte Script Properties (datos) con producción.
3. **Promoción a prod** solo con OK explícito de Aleja, creando una nueva versión en el deployment de prod (la URL no cambia). Antes: tests verdes + prueba en el link de dev.
4. **Cero permisos amplios de Google**: `oauthScopes: []`, solo PropertiesService/LockService, sin mail, sin triggers, sin spreadsheets, sin Drive. Los jugadores no deben ver pantallas de permisos. Cualquier cambio que requiera scopes se consulta antes.
5. Dejar estas instrucciones vigentes y actualizar este archivo al terminar cada etapa.

## 1. Qué es el proyecto
Grupo de tenis de fin de semana en la Sociedad Hebraica Argentina (Hebraica/SHA), coordinado por Aleja (Alejandro Szpektor, alias "Ale Sz."), por WhatsApp. Cada semana hay que: (a) anotar quién quiere jugar en cada turno, (b) sortear quién juega y con quién, (c) sortear quién reserva cada cancha en la app de Hebraica, (d) generar un flyer por turno para mandar al grupo.

La **web app** ("Grupo Tenis SHA", Google Apps Script) hace todo eso. Los jugadores entran por link, se anotan; el sorteo corre solo; los flyers se generan en el celular (canvas) y se comparten/descargan.

### Jugadores (12)
Ale Chueke, Ale Sz. (admin, nunca reserva), Alejandro Yusefoff, Ari Perlov, Ariel Caire, Daniel Gurfinkiel, Daniel Hocsman (sin foto), Diego Gradel, Fabian Aronowicz, Gastón Perel, Javier Lerman (sin foto), Martín Sarwer. Hay alta de nuevos ("Soy nuevo"); en prod ya se coló "Mati" de prueba.

### Turnos
| Clave | Turno | Cancha (color flyer) |
|---|---|---|
| SAB_AM | Sábado mañana | clay naranja |
| SAB_PM | Sábado tarde | azul Australian Open |
| DOM_AM | Domingo mañana | verde pasto |
| DOM_PM | Domingo tarde | verde pasto (**supuesto**, confirmar con Aleja) |
| LUN | Lunes/feriado/otro día | clay naranja |

## 2. Reglas del sorteo (Engine.gs — no cambiar sin hablar con Aleja)
- n anotados → d = floor(n/4) dobles; resto 1 = 1 descansa; 2 = singles; 3 = singles + 1 descansa. Menos de 4 → se completa con "Invitado a conseguir" (2 → singles; 0–1 → sin partido).
- **R1 parejas con memoria:** ventana 28 días, 20.000 muestras, minimiza repetir parejas. (`development-v2`: corta antes si ya juntó 300 sorteos sin ninguna pareja repetida —el óptimo—; mismo resultado posible, ~3x más rápido.)
- **R2 descanso/singles por contador:** descansa/juega singles quien menos lo hizo (descansoSince 2026-08-13, singlesSince 2026-10-10). Nadie descansa 2 veces el mismo fin de semana (si es posible).
- **R3 reserva:** un responsable por partido = quien menos reservó (reservaSince 2026-11-07). Excluidos: 'Ale Sz.' (noBooking), "Invitado a conseguir", y quien ya reservó ese día (la app de Hebraica no permite 2 reservas el mismo día). Sorteo solo entre confirmados.
- **Flyer:** 1080×1500 PNG, turno grande en acento amarillo/lima, avatares con borde lima, anillo rosa + "RESERVA" para el responsable, logo SHA, color de cancha por turno.

## 3. Arquitectura
```
apps-script/Code.gs      backend: doGet, api(req), tick(), bootstrap, acciones, storage, setup()
apps-script/Engine.gs    motor del sorteo (JS puro, corre en Node y GAS)
apps-script/Seed.gs      jugadores + historial inicial (seed())
apps-script/Index.html   cliente (GENERADO por `npm run build`: NO editar a mano, editar src/)
apps-script/appsscript.json
src/                     Index.template.html + Flyer.js (fuente del cliente)
tools/build.js           build del cliente (--check verifica, --dev arma out/dev/ con cartel DEV, --web dev|prod arma la PWA)
tools/serve.js           servidor estático para probar out/web/<env>
web/                     PWA: config.json (URLs backend), icon.svg + icons/, sw.js, install.js
.github/workflows/       pages.yml: tests + publicación en GitHub Pages (rama gh-pages)
test/                    engine.test.js, backend.test.js, robustness.test.js, e2e_server.js (servidor local + /flyers)
assets/                  photos_small.json (10 caras 96px), logo_b64.txt, logo_small.png, seed_history.json
out/                     (ignorado por git) build DEV
```
### Git / GitHub
- Repo: https://github.com/alejaszpeke/sorteotenisSHA. **`chicas-de-tenis` = grupo Chicas de tenis** (ver §4). **`main` = lo que está en PROD** (hoy: snapshot V3). **`development` = DEV, en uso real por el grupo desde la semana del 5/12** (no tocar sin OK). **`development-v2` = mejoras V2**: mergeada en `development` el 08/12/2026 con OK de Aleja (incluye el corte temprano del motor); backend DEV redesplegado (deployment @3) con los datos intactos. Próximas mejoras: seguir en `development-v2` y mergear solo con confirmación concreta de Aleja.
- Se trabaja en `development` (o ramas que salen de ahí). A `main` solo se mergea cuando Aleja aprueba la promoción a prod, y en el mismo momento se crea la nueva versión del deployment de prod.
- Cliente → `google.script.run.api(req)` → `api()` corre `_ensureInit(); tick(); _api(req)` dentro de LockService.
- **Storage** = `PropertiesService.getScriptProperties` (500 KB total, 9 KB por valor; `set` tira error si >9000 **bytes UTF-8** — en `development`; V3 contaba caracteres). Claves: `players`, `cycle:<YYYY-MM-DD del sábado>`, `hist:<fecha>`, `photo:<nombre>` (≤8000 chars), `logo` (≤8800), `cfg` (adminPins), `init`. En `development`: los `cycle:*` de más de 12 semanas se borran al sortear (el `hist:*` se conserva entero); el admin ve "Espacio usado".
- **Ciclo:** abre lunes 12:00, cierra miércoles 22:00, termina el lunes siguiente 12:00. Hora fija UTC-3.
- **Sorteo perezoso:** `tick()` sortea en el primer acceso posterior al cierre si `!c.drawn && !c.noAuto`. Sin triggers.
- **V2 (`development-v2`), por qué tardaba el automático:** el cálculo dura segundos, pero nadie disparaba el pedido: la app abierta/instalada no volvía a consultar y mostraba "sorteando…" hasta recargar. Arreglo: el cliente consulta solo a la hora del cierre (`closeAt` del servidor), cada 4 s mientras está cerrado sin sortear, cada 2 min con la inscripción abierta, y al volver a la app (`visibilitychange`/`pageshow`/`online`); al salir el sorteo salta a la pestaña Sorteo. Además Script Properties se lee una sola vez por pedido (antes en cada acceso), lock de 30 s y `c.drawMs` (el admin ve cuánto tardó).
- **V2: horario configurable** (`setSchedule`: `closeDow` 1-5, `closeHour`, `closeMin`, en `cfg`; rige desde el ciclo actual; si la semana estaba en pausa y el horario nuevo no pasó, vuelve el automático). La apertura (lunes 12:00) no cambia.
- **V2: sortear un turno** (`drawTurno`): sortea/re-sortea solo ese turno con las mismas reglas, contando descansos/reservas/parejas ya sorteados ese finde; los demás turnos no cambian. `resetTurno` después del cierre que deja la semana sin sorteo pone `noAuto` (no se re-sortea todo solo). En la UI el botón aparece con la inscripción cerrada o ya sorteado (antes cerraría la inscripción de todos).
- **Admin:** PIN por defecto `2026` (**cambiar ya**, `addAdmin` suma PINs). `_canEdit`: un no-admin solo edita si no está sorteado y now < closeAt (causa del "botón que no deja hacer clic" cuando el ciclo ya está cerrado/sorteado).
- **Acciones de `_api`:** register, unregister, newPlayer, setPhoto (sin PIN), setTurno, removePlayer, drawNow, redraw, resetWeek (limpia todo y pone noAuto), resetTurno, resetMatch (quita el partido; sus jugadores quedan inscriptos, no cuentan como descanso), redrawMatch, editMatch, setLogo, addAdmin, **changePin** (solo `development`: reemplaza el PIN con el que entró el admin; así se da de baja el 2026), **drawTurno** y **setSchedule** (V2: en `development` y `development-v2`, no en prod). Las de reset/redraw/edit/setLogo/addAdmin/changePin/drawTurno/setSchedule exigen admin.
- **Cambios de robustez en `development` (sin tocar reglas del sorteo):** fotos/logo solo como data-URL de imagen base64; `newPlayer` valida la foto antes de crear (antes quedaba creado a medias) y rechaza duplicados sin importar mayúsculas; fecha del día extra validada (lunes previo..lunes siguiente al sábado); teléfonos solo visibles para admin; aviso en Admin si sigue activo el PIN 2026; cliente ignora dobles toques mientras hay un pedido en curso y vuelve a preguntar "¿Quién sos?" si el nombre guardado ya no existe; `setup()` para inicializar un proyecto nuevo desde el editor.
- `appsscript.json`: America/Argentina/Buenos_Aires, V8, `oauthScopes: []`, webapp `executeAs: USER_DEPLOYING`, `access: ANYONE_ANONYMOUS`.
- Los .gs tienen shims `typeof module !== 'undefined'` para correr en Node: mantenerlos.

## 4. Entornos
### PRODUCCIÓN (congelada, Versión 3)
- Script ID: `1sr-q3WpG41PcW4kcmFd9yaPi0ARNvC3iYRe0iAyyk5YoILYC5QHLtxDj`
- Deployment ID: `AKfycbyh5dp9_2NGvvTyYuO5uP98tLb3v3yG3mSj8InUCIcUnugOjT08LCiXDeydbeb1la8EaA`
- URL: https://script.google.com/macros/s/AKfycbyh5dp9_2NGvvTyYuO5uP98tLb3v3yG3mSj8InUCIcUnugOjT08LCiXDeydbeb1la8EaA/exec
- Corre como Aleja; acceso "Cualquiera". Hay además un deployment archivado "Sin título".
- Snapshot en `apps-script/` = lo desplegado en V3 (hashes SHA-256 prefijo: Code b1044f9e, Seed 57817f2a, Index 8bfbf8b1 sin newline final).
- Estado de datos (con basura de prueba): ciclo sorteado sáb 5/12 con 8 inscriptos, SAB_AM "No habilitado", "Mati" de prueba. **Aleja debe** apretar "Reiniciar semana" en Admin, revisar turnos, cambiar el PIN y pedir que Mati se reanote.
### DESARROLLO / PRUEBAS (creado 01/12/2026 con clasp)
- Proyecto Apps Script "Grupo Tenis SHA - DEV" (cuenta de Aleja). `DEV_SCRIPT_ID = 1ISxMHviZFu6jNnkwzPHGM2GEDRZF33j_diM-nZXdKs4Vu0s0wD6y3XYM`
- Deployment DEV: `AKfycbysO0VVILt14caMsQWBGMCqhpANUR1X7uPo_wIBcdg7lsEy59AqHCDNGj3lr7Ij29joTg`
- `DEV_URL` (backend + app vieja con cartel): https://script.google.com/macros/s/AKfycbysO0VVILt14caMsQWBGMCqhpANUR1X7uPo_wIBcdg7lsEy59AqHCDNGj3lr7Ij29joTg/exec
- **App web DEV (instalable):** https://alejaszpeke.github.io/sorteotenisSHA/dev/
- Arranca con fotos y logo precargados (los mete `build:dev` en Seed.gs). PIN admin DEV inicial: 2026.
- Redesplegar DEV: `npm run deploy:dev` (build:dev → `clasp push --force` → nueva versión del mismo deployment; URL igual). `.clasp.json` (gitignored) apunta a DEV con `rootDir: out/dev`. **Nunca** apuntar clasp a prod sin OK de Aleja.
- clasp está logueado como la cuenta de Aleja en esta PC (~/.clasprc.json). Ojo: clasp quedó instalado en el npm global del usuario; desde la herramienta PowerShell de Claude Code (sandbox) puede no verse → correrlo en la terminal del usuario.

### DEV2 / PRUEBAS V2 (creado 02/12/2026 con clasp) — rama `development-v2`
- Proyecto Apps Script "Grupo Tenis SHA - DEV2": `16lCvtECrQS-P4-1Gs05pFH4fAI77v8QYyD3VS5jJj5ZPsqUVmqezHMbG`. Datos propios (no comparte nada con DEV ni prod). PIN admin inicial 2026.
- Deployment DEV2: `AKfycbyodCX8Yx0_I_nQjKBFxlNJqQdgQoua8lI9oOZLsg4iqUWPdXo-VqGRVh0lCw4RUaHT` → https://script.google.com/macros/s/AKfycbyodCX8Yx0_I_nQjKBFxlNJqQdgQoua8lI9oOZLsg4iqUWPdXo-VqGRVh0lCw4RUaHT/exec
- **App web DEV2:** https://alejaszpeke.github.io/sorteotenisSHA/dev2/ (cartel violeta). La publica `.github/workflows/pages-dev2.yml` en cada push a `development-v2`, reemplazando SOLO `dev2/` en gh-pages. "Publicar app" (push a `main`/`development`) rearma gh-pages de cero y también rearma `/dev2/` desde `development-v2`, así que ya no se borra.
- Redesplegar DEV2: `npm run deploy:dev2` (en la terminal del usuario). Su `.clasp.json` vive en `out/dev2/` (con `.claspignore`); el `.clasp.json` de la raíz sigue apuntando a DEV. clasp no deja crear un proyecto en una subcarpeta si hay `.clasp.json` en una carpeta padre: para crear otro hubo que apartar el de la raíz un momento.
- Claves de localStorage: DEV y prod usan `sha_me`/`sha_pin`; DEV2 usa `sha_dev2_*` (mismo dominio github.io: si no, se pisaban). Cache del service worker con prefijo por entorno.

### CHICAS DE TENIS (creado 08/12/2026 con clasp) — rama `chicas-de-tenis`
- Segundo grupo (mujeres): mismo club, logo, turnos y reglas del sorteo. **Mismo código** que Hebraica; cambia solo la config de grupo (`web/config.json` → `chicas.group`, que el build mete en Seed.gs como `GROUP_CFG`; Hebraica = `GROUP_CFG = null`, sin cambios). Flags: `fem` (textos en femenino, "Invitada a conseguir" también en flyer y notas), `approval` (alta con aprobación), `theme: pink` (fondo frambuesa #4b0f31; canchas y flyers iguales), `adminPin: 2027`, `engine.noBooking: []` (todas pueden reservar).
- Proyecto Apps Script "Chicas de tenis": `1kqKu-uKX5Cme_Rbz9bgrFPukOZAJOYQl2l2bASJ-_rTeTiPgRnKreE7i`. Deployment: `AKfycbz3SXQDCh5IzH5IgzX385d96D4zwKNX-x-h0XKi2zD_u00_iSzXCU8H6od1qxEATK5Yjw` (@1). Datos propios (arrancó con 0 jugadoras). PIN admin 2027 (el 2026 no sirve ahí).
- **Link para las chicas:** https://alejaszpeke.github.io/sorteotenisSHA/chicas/ (lo publica `.github/workflows/pages-chicas.yml` en cada push a `chicas-de-tenis`, reemplazando solo `chicas/`).
- **Alta con aprobación:** cada celular genera un token al azar (localStorage `sha_chicas_tok`) que viaja como `req.tok`; el servidor guarda `devices` = {tok: {n, ok, at}}. "Soy nueva" → `join` (jugadora `pending`, invisible para las demás). "Ya estaba anotada" (celular nuevo o datos borrados) → `claim` (celular pendiente; el historial no se pierde). La admin aprueba/rechaza en Admin → "Para aprobar" (`approve`/`reject` por nombre; `approveDevice`/`rejectDevice` con **`dtok`**, porque `tok` es el del propio celular de la admin). Cada una se anota/baja solo a sí misma (el servidor usa el nombre del celular; la admin que también juega usa el botón grande igual). Nombres repetidos bloqueados sin importar mayúsculas/tildes/espacios. Topes: 30 pendientes, 100 celulares.
- Delegar admin: la nueva admin entra con 2027 y en Admin agrega su propio PIN ("Agregar admin"); después conviene cambiar el 2027.
- Redesplegar backend: `npm run deploy:chicas` (terminal del usuario; `.clasp.json` en `out/chicas/`). Local: `e2e-chicas` (8766, backend en memoria, PIN 2027) y `web-chicas` (8782, contra el backend real) en `.claude/launch.json`.
- **Ojo publicación:** "Publicar app" (push a main/development) rearma gh-pages de cero. El `pages.yml` de `chicas-de-tenis` ya rearma también `/chicas/`, pero GitHub usa el `pages.yml` de la rama pusheada: hasta que ese cambio esté en `development` (y `main`), un push ahí borra `/chicas/` (se recupera re-corriendo "Publicar chicas" en Actions o pusheando a `chicas-de-tenis`).
- Mejoras futuras para ambos grupos: hacerlas en el código común (ramas de development) y mergearlas a `chicas-de-tenis`; nunca copiar código.

## 4b. Versión web (GitHub Pages) — arquitectura híbrida
- Por qué: GitHub Pages es estático (no guarda datos); la app de Apps Script corre en un iframe de Google y no se puede instalar como app con ícono propio. Híbrido = **frontend en GitHub Pages (PWA instalable)** + **backend Apps Script** (datos, lock, sorteo), sin scopes nuevos.
- Backend: `doPost(e)` recibe `{"action":...}` como `text/plain` (sin preflight CORS) y responde JSON (ContentService). `doGet(?q=...)` igual, para pruebas. `doGet` sin parámetros sigue sirviendo la app vieja.
- Probado 01/12/2026: un POST **anónimo** (sin cookies) al /exec de DEV responde JSON sin redirigir al dominio openpack → resuelve el riesgo de acceso de jugadores con Gmail personal (solo para la versión web).
- Cliente: si existe `window.API_URL` usa `fetch` (credentials: omit). `web/config.json` define la URL del backend por entorno. `tools/build.js --web dev|prod` arma `out/web/<env>/` con manifest, `sw.js` (red primero, cache de respaldo, nunca cachea la API), íconos e `install.js` (botón "Instalar" en Android; instrucciones en iPhone).
- Ícono: `web/icon.svg` (diseño propio: pelota lima sobre cancha verde + "SHA"); PNGs en `web/icons/` (512 any+maskable, 192, 180 apple-touch, 32 favicon), generados con Edge headless.
- Publicación: `.github/workflows/pages.yml` en cada push a `main` o `development`: tests → build → push forzado a la rama `gh-pages`. Raíz `/` = main (hoy redirige al link de Apps Script de prod hasta promover), `/dev/` = development. Pages activado 01/12/2026 (Deploy from branch `gh-pages` / root). Verificado online: /dev/ carga 12 jugadores desde el backend DEV, manifest + service worker OK; / redirige a prod.
- **Promoción a prod de la versión web:** (1) nueva versión del deployment de prod con el Code.gs que tiene `doPost`; (2) merge development → main (el workflow publica la raíz con `web/config.json` prod). Hasta entonces la raíz redirige.

## 5. Procedimientos
- **Requisitos (Windows):** Node LTS, Git y GitHub CLI (instalados con winget el 30/11/2026). Sin Python.
- **Tests:** `npm test` = build --check + engine + backend + robustness (incluye temporada simulada de 40 fines de semana con límites reales de Script Properties y medición de tiempo del sorteo) + v2 (corte temprano, horario, sortear un turno).
- **E2E manual:** `npm run e2e` → http://localhost:8765 (app DEV con backend en memoria, PIN 1234; `POST /now ["2026-12-02",21,59.8]` fija el reloj, que después avanza en tiempo real; `POST /reset`) y http://localhost:8765/flyers (galería de flyers). En Claude Code: `.claude/launch.json` → `e2e-dev` en el navegador integrado.
- **Probar la web local contra el backend DEV real:** `npm run build:web` y `node tools/serve.js out/web/dev 8780` (o `web-dev` en `.claude/launch.json`).
- **Build del cliente:** `npm run build` (prod) / `npm run build:dev` (out/dev con cartel). Compila los `<script>` para detectar errores de sintaxis.
- **Deploy sin clasp (como se hizo):** editor Apps Script en Chrome, `monaco.editor.getModels()` (Código.gs, Engine.gs, Seed.gs, Index.html) → `setValue` → Ctrl+S → verificar SHA-256 con `crypto.subtle`. Contenido en `String.raw` (sin backticks ni `${`). Pegar a mano base64 corrompe: verificar por chunks.
- **Nueva versión en un deployment:** Implementar → Administrar implementaciones → lápiz → Versión: Nueva versión → Implementar (URL igual).
- **Fotos/logo:** `setPhoto` ≤8000 chars (JPEG 96px), `setLogo` ≤8800; `photos_small.json` y `logo_b64.txt` en `assets/`. Faltan fotos de Daniel Hocsman y Javier Lerman.

## 6. Riesgos y pendientes
1. PIN 2026 sin cambiar (prod). En V3 `addAdmin` solo suma PINs: **no hay forma de dar de baja el 2026 desde la app** hasta promover `changePin`.
1b. PIN de 4 dígitos sin límite de intentos: con el link público se puede probar por fuerza bruta (~10.000 intentos). Mitigación sugerida: PIN de 6-8 dígitos. Un bloqueo por intentos fallidos se puede agregar, pero permitiría que un tercero bloquee a los admins: decidir con Aleja.
1c. Repo GitHub: ver si es público. Contiene fotos de jugadores, nombres, URL de prod y el PIN inicial.
1d. El sorteo completo (5 turnos × 13, 20.000 muestras) tarda ~1,7 s en Node (~0,5 s con el corte temprano de V2); en Apps Script puede tardar varios segundos. Durante ese tiempo otros pedidos esperan el lock (máx 20 s) y podrían ver un error y reintentar.
1e. Si el admin anota "Invitado a conseguir" y quedan 3 en total, el motor agrega otro invitado (2 invitados en el partido). No es bug de regla, pero conviene saberlo.
2. El link de Apps Script redirige al dominio Workspace de Aleja (`/a/macros/openpack.com.ar/...`): jugadores con Gmail personal podrían ser bloqueados (no probado con la app vieja). **La versión web lo evita**: la API anónima funciona (probado en DEV 01/12/2026).
3. `navigator.share` sin probar en celular real.
4. DOM_PM = verde: confirmar.
5. Límite 500 KB de Script Properties: vigilar con fotos + historial.
6. Documentación vieja: `claude/plan-app-sorteo.md` (proyecto claude.ai) describe PWA+Sheet+trigger, **superado**; actualizar. No existe GUIA.md vigente.
7. Mejoras a considerar (proponer, no imponer): botón "mover a descansa" al quitar partido, aviso por WhatsApp compartible, historial visible. (PWA instalable + ícono: hecho en `development`.)
8. Cada acción en la versión web tarda ~2 s (ida y vuelta a Apps Script); hay barra de carga arriba. La respuesta incluye fotos (~35 KB) en cada acción: optimizable si molesta.
9. Instalación en celular real (Android e iPhone) sin probar todavía: probar con el link DEV.

## 7. Cómo trabajar
- Cambios chicos, tests primero, probar en DEV, mostrarle a Aleja, recién ahí promover.
- No inventar datos ni reglas; si algo no está claro, preguntar.
- Mantener este archivo actualizado.
