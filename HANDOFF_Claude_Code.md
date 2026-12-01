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
- **R1 parejas con memoria:** ventana 28 días, 20.000 muestras, minimiza repetir parejas.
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
tools/build.js           build del cliente (--check verifica, --dev arma out/dev/ con cartel DEV)
test/                    engine.test.js, backend.test.js, robustness.test.js, e2e_server.js (servidor local + /flyers)
assets/                  photos_small.json (10 caras 96px), logo_b64.txt, logo_small.png, seed_history.json
out/                     (ignorado por git) build DEV
```
### Git / GitHub
- Repo: https://github.com/alejaszpeke/sorteotenisSHA. **`main` = lo que está en PROD** (hoy: snapshot V3). **`development` = trabajo en curso.**
- Se trabaja en `development` (o ramas que salen de ahí). A `main` solo se mergea cuando Aleja aprueba la promoción a prod, y en el mismo momento se crea la nueva versión del deployment de prod.
- Cliente → `google.script.run.api(req)` → `api()` corre `_ensureInit(); tick(); _api(req)` dentro de LockService.
- **Storage** = `PropertiesService.getScriptProperties` (500 KB total, 9 KB por valor; `set` tira error si >9000 **bytes UTF-8** — en `development`; V3 contaba caracteres). Claves: `players`, `cycle:<YYYY-MM-DD del sábado>`, `hist:<fecha>`, `photo:<nombre>` (≤8000 chars), `logo` (≤8800), `cfg` (adminPins), `init`. En `development`: los `cycle:*` de más de 12 semanas se borran al sortear (el `hist:*` se conserva entero); el admin ve "Espacio usado".
- **Ciclo:** abre lunes 12:00, cierra miércoles 22:00, termina el lunes siguiente 12:00. Hora fija UTC-3.
- **Sorteo perezoso:** `tick()` sortea en el primer acceso posterior al cierre si `!c.drawn && !c.noAuto`. Sin triggers.
- **Admin:** PIN por defecto `2026` (**cambiar ya**, `addAdmin` suma PINs). `_canEdit`: un no-admin solo edita si no está sorteado y now < closeAt (causa del "botón que no deja hacer clic" cuando el ciclo ya está cerrado/sorteado).
- **Acciones de `_api`:** register, unregister, newPlayer, setPhoto (sin PIN), setTurno, removePlayer, drawNow, redraw, resetWeek (limpia todo y pone noAuto), resetTurno, resetMatch (quita el partido; sus jugadores quedan inscriptos, no cuentan como descanso), redrawMatch, editMatch, setLogo, addAdmin, **changePin** (solo `development`: reemplaza el PIN con el que entró el admin; así se da de baja el 2026). Las de reset/redraw/edit/setLogo/addAdmin/changePin exigen admin.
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
### DESARROLLO / PRUEBAS (a crear — primera tarea)
1. Aleja crea (o Claude Code con clasp, si Aleja acepta) un proyecto Apps Script nuevo "Grupo Tenis SHA — DEV".
2. `npm run build:dev` y subir **`out/dev/*`** (Code, Engine, Seed, Index con cartel DEV, appsscript.json). Con clasp: `clasp create --type webapp --rootDir out/dev` + `clasp push`; el login de clasp pide scopes del lado del desarrollador, no de los jugadores — avisarle a Aleja y confirmar.
3. Implementar como aplicación web (ejecutar como yo / cualquiera). Ese link es DEV. Ejecutar `setup()` una vez desde el editor; cargar fotos/logo.
4. Anotar acá el Script ID y la URL de DEV: `DEV_SCRIPT_ID = (pendiente)`, `DEV_URL = (pendiente)`.
5. ✅ Cartel "DEV" listo: lo inserta `tools/build.js --dev` solo en `out/dev/Index.html` (nunca en `apps-script/`, que es lo que va a prod).

## 5. Procedimientos
- **Requisitos (Windows):** Node LTS, Git y GitHub CLI (instalados con winget el 30/11/2026). Sin Python.
- **Tests:** `npm test` = build --check + engine + backend + robustness (incluye temporada simulada de 40 fines de semana con límites reales de Script Properties y medición de tiempo del sorteo).
- **E2E manual:** `npm run e2e` → http://localhost:8765 (app DEV con backend en memoria, PIN 1234; `POST /now ["2026-12-02",22,5]` mueve el reloj; `POST /reset`) y http://localhost:8765/flyers (galería de flyers). En Claude Code: `.claude/launch.json` → `e2e-dev` en el navegador integrado.
- **Build del cliente:** `npm run build` (prod) / `npm run build:dev` (out/dev con cartel). Compila los `<script>` para detectar errores de sintaxis.
- **Deploy sin clasp (como se hizo):** editor Apps Script en Chrome, `monaco.editor.getModels()` (Código.gs, Engine.gs, Seed.gs, Index.html) → `setValue` → Ctrl+S → verificar SHA-256 con `crypto.subtle`. Contenido en `String.raw` (sin backticks ni `${`). Pegar a mano base64 corrompe: verificar por chunks.
- **Nueva versión en un deployment:** Implementar → Administrar implementaciones → lápiz → Versión: Nueva versión → Implementar (URL igual).
- **Fotos/logo:** `setPhoto` ≤8000 chars (JPEG 96px), `setLogo` ≤8800; `photos_small.json` y `logo_b64.txt` en `assets/`. Faltan fotos de Daniel Hocsman y Javier Lerman.

## 6. Riesgos y pendientes
1. PIN 2026 sin cambiar (prod). En V3 `addAdmin` solo suma PINs: **no hay forma de dar de baja el 2026 desde la app** hasta promover `changePin`.
1b. PIN de 4 dígitos sin límite de intentos: con el link público se puede probar por fuerza bruta (~10.000 intentos). Mitigación sugerida: PIN de 6-8 dígitos. Un bloqueo por intentos fallidos se puede agregar, pero permitiría que un tercero bloquee a los admins: decidir con Aleja.
1c. Repo GitHub: ver si es público. Contiene fotos de jugadores, nombres, URL de prod y el PIN inicial.
1d. El sorteo completo (5 turnos × 13, 20.000 muestras) tarda ~1,7 s en Node; en Apps Script puede tardar 10-20 s. Durante ese tiempo otros pedidos esperan el lock (máx 20 s) y podrían ver un error y reintentar.
1e. Si el admin anota "Invitado a conseguir" y quedan 3 en total, el motor agrega otro invitado (2 invitados en el partido). No es bug de regla, pero conviene saberlo.
2. El link redirige al dominio Workspace de Aleja (`/a/macros/openpack.com.ar/...`): jugadores con Gmail personal podrían ser bloqueados. **No probado.** Probar con ventana privada / Gmail personal; si falla, evaluar alternativas (otro hosting estático + backend, o cuenta Gmail personal para el proyecto) — consultar a Aleja.
3. `navigator.share` sin probar en celular real.
4. DOM_PM = verde: confirmar.
5. Límite 500 KB de Script Properties: vigilar con fotos + historial.
6. Documentación vieja: `claude/plan-app-sorteo.md` (proyecto claude.ai) describe PWA+Sheet+trigger, **superado**; actualizar. No existe GUIA.md vigente.
7. Mejoras a considerar (proponer, no imponer): botón "mover a descansa" al quitar partido, PWA instalable/ícono, aviso por WhatsApp compartible, historial visible, test de acceso externo.

## 7. Cómo trabajar
- Cambios chicos, tests primero, probar en DEV, mostrarle a Aleja, recién ahí promover.
- No inventar datos ni reglas; si algo no está claro, preguntar.
- Mantener este archivo actualizado.
