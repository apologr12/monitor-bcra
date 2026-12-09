# AI_MEMORY: Monitor BCRA

Archivo de contexto para sesiones futuras con asistentes de IA. **Actualizarlo con cada cambio** (pedido explícito del usuario, junto con el README).

## Objetivo del usuario

El usuario ve que el BCRA anuncia compras de dólares todo el tiempo, pero las reservas brutas no suben en proporción. Quiere una web que, con datos oficiales del BCRA, estime reservas netas, detecte pagos de deuda, muestre cuántos pesos hay emitidos, calcule el "precio" del dólar si se recomprara la base monetaria y junte todos los datos macro relevantes. Escribe en español (rioplatense en la UI).

## Arquitectura

- Sitio estático sin build ni dependencias. Todo lo publicable vive en `public/`: `index.html` (estructura y textos fijos), `styles.css`, `app.js` (todo envuelto en un bloque `{ }`), `favicon.svg`, `_headers`.
- Datos: `public/data/snapshot.json` (`{generado, desde, series:{clave:[[fecha,valor],...]}, externos:{dolares, riesgoPais}}`) generado por `scripts/build_snapshot.py`. La lista de series está en `public/data/series.json` (`monetarias`: clave→id v4.0, `cambiarias`: clave→código).
- Carga en `boot()`: lee series.json y snapshot → `render()` → `live()` pide en paralelo a la API solo desde (última fecha − 10 días) y fusiona con `merge()` → vuelve a renderizar. Si todas las consultas fallan, queda la copia (el estado lo dice).
- La API del BCRA responde con `Access-Control-Allow-Origin: *`, así que funciona desde el navegador.
- Gráficos: SVG propios (`lineChart`, `barChart`) con ResizeObserver, tooltip y cruz. `lineChart` rellena con degradé las series sólidas cuando hay hasta 3 y no es escala log (`s.area` u `o.area:false` lo fuerzan), marca el último punto y anima el trazo sólo en el primer dibujo (`fig._drawn`). `barChart` agrupa cada mes en `<g class="col">` para atenuar el resto al pasar el mouse. Paleta categórica validada del skill de dataviz (azul, naranja, aqua, amarillo, magenta, en ese orden fijo).
- Configuración del usuario (qué restar a las netas y período) en localStorage: claves `bcraMonitor.cfg` y `bcraMonitor.p`.

## Publicación (Cloudflare Pages)

- Repositorio público en GitHub: `https://github.com/apologr12/monitor-bcra` (rama `main`, permisos de escritura habilitados para GitHub Actions).
- Sitio publicado en Cloudflare Pages (Opción A, integración con Git): `https://monitor-bcra.pages.dev`, carpeta `public/` (definida en `wrangler.toml`, proyecto `monitor-bcra`), sin build command.
- Automatización: `.github/workflows/actualizar-datos.yml` corre lunes a viernes a las 13:17 y 22:47 UTC (y a mano o al subir código), ejecuta `scripts/build_snapshot.py` y commitea `public/data/snapshot.json` solo si cambiaron los datos (si no hubo cambios, termina en éxito sin commit). Con la integración Git de Cloudflare activa (Opción A), cada commit a `main` vuelve a publicar el sitio solo. Opción B (inactiva): variable `CF_DIRECT_UPLOAD=true` + secretos `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`, publica con `cloudflare/wrangler-action`.
- `public/_headers` define una CSP: si se agrega una fuente externa nueva en `app.js`, hay que sumarla a `connect-src`, o el navegador la bloquea en producción. Verificada activa en `https://monitor-bcra.pages.dev` junto con caché de 10 minutos para `/data/*`.
- El script es tolerante a fallas: conserva series anteriores si alguna falla y sale con error (sin escribir) si fallan las reservas, si la serie de reservas retrocede o si falla más de la mitad.

## Series clave (API monetarias v4.0)

- 1 reservas (USD M, 2 días hábiles de rezago). 77 a 82: variación diaria de reservas por compra de divisas (78), organismos internacionales (79), otras operaciones del sector público (80), efectivo mínimo (81) y otras (82).
- 1243 cuentas corrientes en ME en el BCRA (encajes, USD M). 158 LEBAC, LEDIV y BOPREAL (USD M). 1266 depósitos del gobierno en ME (en ARS M; se divide por 84, el tipo de cambio de valuación).
- 15 base monetaria, 17 billetes del público, 1233 M2, 1234 M3, 1239 M2 privado, 25 M2 privado interanual, 46 a 59 factores de explicación de la base (f46 = total).
- 27 y 28 inflación mensual e interanual, 29 REM a 12 meses, 44 y 45 TAMAR (TNA y TEA), 150 caución, 1189 plazo fijo, 31 UVA (se usa como deflactor diario).
- 5 mayorista, 1187 y 1188 bandas cambiarias.
- Cambiarias v1.0: XAU (USD por onza) y CNY (`tipoPase` = USD por yuan). Paginan de a 1000 registros: el script y la web piden año por año.

## Supuestos (revisar periódicamente)

- Swap con China: 130.000 M CNY en total (renovado el 5/8/2026 por 5 años, hasta 2031); tramo activado 35.000 M CNY. Por defecto se resta completo, valuado al CNY de cada día.
- REPO por defecto: 2025-01-03 USD 1.000 M; 2025-06-11 USD 3.000 M; 2026-01-07 USD 6.000 M. En julio de 2026 se refinanciaron los 6.000 M hasta septiembre de 2028 (fechas aproximadas).
- Oro: 1,98 millones de onzas troy (unas 61,7 t).
- BOPREAL y depósitos del Tesoro vienen desactivados por defecto. Las consultoras (por ejemplo Yier: unos USD 7.300 M netos en noviembre de 2026) restan encajes, swap, REPO, SEDESA, organismos y vencimientos de BOPREAL de corto plazo. Nuestra cifra por defecto (unos USD 6.740 M el 2/12/2026) está en ese rango.
- Detección de pagos: |serie 79 o 80| ≥ USD 300 M en un día. Se marca "coincide con Bonares y Globales" si es negativo y cae entre el 5 y el 15 de enero o de julio.

## Restricciones del entorno de vista previa

- La web también está publicada como artifact de claude.ai (slug `cc2f7e74-ada7-4dff-84b3-49b7680cc794`, privado del usuario). Ahí la CSP bloquea `fetch` a hosts externos, así que funciona solo con `data/snapshot.json` (por eso existe la copia). Para republicar: `publish_files` con los archivos de `public/` (sin `_headers`), manteniendo las mismas rutas (`index.html`, `data/snapshot.json`, etc.).
- En la sesión de desarrollo no se permitió levantar un servidor local; las pruebas se hicieron con Playwright interceptando `http://local.test/**` para servir los archivos desde el disco.

## Ideas pendientes

- Separar FMI de otros organismos (la API no lo distingue; habría que cruzar con comunicados).
- Agregar el cronograma de vencimientos de deuda del Tesoro y del BCRA (BOPREAL por serie).
- Agregar tenencias de DEG y posición con el FMI (requiere otra fuente).
- Exportar CSV de los cálculos.

## Historial de cambios

- 2026-12-09: Mejora gráfica. Encabezado con degradé y retícula, cifras clave en tarjetas con variación en chip verde/rojo, selector de período segmentado, navegación con píldoras y sección activa (IntersectionObserver), secciones numeradas y alternadas, leyendas en píldoras, tooltips translúcidos, áreas con degradé y animación de trazo, barras del puente animadas con degradé, calculadora y cifras en tarjetas, tablas con encabezados en versalitas. No usar `font-variant-numeric: tabular-nums` ni `ss01`: en Schibsted Grotesk ensanchan puntos y comas ("1 . 977").
- 2026-12-09: Publicado en GitHub (`apologr12/monitor-bcra`) y Cloudflare Pages (`https://monitor-bcra.pages.dev`) con integración de Git (Opción A). Permisos de escritura de GitHub Actions y workflow `Actualizar datos del BCRA` verificados en producción, junto con cabeceras CSP (`public/_headers`) y carga de `/data/snapshot.json`.
- 2026-12-09: Preparado para Cloudflare Pages. Sitio movido a `public/`; `wrangler.toml`, `_headers` (CSP y caché), favicon, `.gitignore`; workflow con dos corridas diarias, opción de subida directa con wrangler y `git pull --rebase`; script de snapshot tolerante a fallas. Repo git inicializado.
- 2026-12-04: Primera versión. Puente de reservas, calculadora de netas, detección de pagos, tipo de cambio implícito, pesos y factores de la base, inflación y tasas, dólar y bandas, balance, metodología. Script de snapshot y workflow diario de GitHub Actions.
