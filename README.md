# Monitor BCRA

Página web que junta en un solo lugar los datos oficiales del Banco Central de la República Argentina (BCRA) para responder una pregunta concreta: **si el BCRA compra tantos dólares, ¿por qué las reservas no suben en la misma medida?**

- **Sitio publicado:** https://monitor-bcra.pages.dev
- **Repositorio:** https://github.com/apologr12/monitor-bcra

Con los datos al 2 de diciembre de 2026: en 2026 el BCRA compró USD 16.495 M, pero las reservas brutas subieron USD 7.710 M. La diferencia se explica casi toda por los organismos internacionales (−USD 6.147 M), las operaciones de deuda del sector público (−USD 3.210 M) y la baja del oro (unos −USD 1.531 M de valuación).

## Qué muestra

| Sección | Contenido |
|---|---|
| Cifras clave | Reservas brutas y netas estimadas, compras de divisas, saldo con organismos y sector público, base monetaria (nominal y real), pesos de base por dólar neto, inflación y riesgo país. |
| Adónde fueron los dólares | Puente de reservas del período: saldo inicial, compras, organismos internacionales, sector público, encajes, otras operaciones (con el efecto estimado del oro y del yuan) y saldo final. Gráfico mensual de esos factores. |
| Reservas netas | Brutas frente a netas estimadas, día por día. Calculadora para elegir qué restar: encajes, swap con China (completo o solo el tramo activado), REPO, BOPREAL, depósitos del Tesoro y otros pasivos. |
| Pagos de deuda | Días con movimientos de más de USD 300 M con organismos internacionales o por operaciones del sector público, marcando los que coinciden con los vencimientos de Bonares y Globales. |
| Respaldo del peso | Tipo de cambio implícito: efectivo, base monetaria, M2 y M3 divididos por las reservas brutas y netas (el "precio" del dólar si se recomprara cada agregado), frente al oficial. |
| Pesos emitidos | Base monetaria, variación nominal y real, factores de explicación (compras, Tesoro, etc.) y agregados en términos reales. |
| Inflación y tasas | IPC mensual e interanual, expectativas del REM, TAMAR, plazo fijo, caución y tasa real esperada. |
| Dólar | Mayorista frente a las bandas cambiarias, brecha con MEP, CCL y blue, y riesgo país. |
| Balance BCRA | Depósitos en dólares, encajes, BOPREAL, depósitos y adelantos al Tesoro, pasivos monetarios, depósitos y préstamos. |

Un selector de período (30 días, 90 días, año en curso, 12 meses, desde 2024) cambia todos los cálculos.

## Cómo funciona

- **Sitio estático**, sin dependencias ni proceso de build. Todo lo que se publica está en `public/`: `index.html`, `styles.css`, `app.js`, `favicon.svg`, `_headers` y `data/`.
- Al abrir la página se carga la copia guardada `public/data/snapshot.json` y se dibuja todo. Después se consulta **la API del BCRA en vivo** (permite pedidos desde el navegador) solo para los días nuevos. Si la API no responde, queda la copia y el indicador lo avisa.
- `public/data/series.json` lista las series que se usan (lo leen tanto la web como el script).
- `scripts/build_snapshot.py` regenera la copia (solo biblioteca estándar de Python). Si una serie falla conserva la versión anterior; si fallan las reservas o más de la mitad de las series, termina con error y no escribe nada, para que nunca se publique una copia rota.

### Fuentes

| Fuente | Uso |
|---|---|
| `api.bcra.gob.ar/estadisticas/v4.0/monetarias/{id}` | Todas las series monetarias (oficial) |
| `api.bcra.gob.ar/estadisticascambiarias/v1.0/Cotizaciones/{XAU,CNY}` | Precio del oro y del yuan para estimar efectos de valuación y el swap (oficial) |
| `dolarapi.com/v1/dolares` | MEP, CCL, blue, tarjeta (no oficial, opcional) |
| `api.argentinadatos.com/v1/finanzas/indices/riesgo-pais` | Riesgo país (no oficial, opcional) |

## Uso local

```bash
cd bcra-monitor
python3 scripts/build_snapshot.py      # opcional: actualiza public/data/snapshot.json
python3 -m http.server 8000 -d public  # y abrir http://localhost:8000
```

Hace falta un servidor: si se abre `index.html` con doble clic, el navegador bloquea la lectura de los archivos JSON locales.

## Publicar en Cloudflare Pages con actualización automática

Cómo funciona la automatización: un workflow de GitHub Actions (`.github/workflows/actualizar-datos.yml`) corre dos veces por día hábil (10:17 y 19:47, hora argentina), descarga los datos del BCRA y, si cambiaron, commitea `public/data/snapshot.json`. Cloudflare Pages detecta el commit y vuelve a publicar el sitio solo. Además, cada visitante pide a la API del BCRA los días que falten, así que la página está al día aunque la copia tenga unas horas.

### Opción A (recomendada): integración con Git

1. **Subir el proyecto a GitHub.** Crear un repositorio vacío (`apologr12/monitor-bcra`) y, desde esta carpeta:
   ```bash
   git remote add origin https://github.com/apologr12/monitor-bcra.git
   git push -u origin main
   ```
2. **Permitir que el workflow commitee.** En GitHub: Settings → Actions → General → Workflow permissions → *Read and write permissions* → Save.
3. **Crear el proyecto en Cloudflare.** Dashboard → Workers & Pages → Create → Pages → *Connect to Git* → elegir el repositorio.
4. **Configuración de build:**
   | Campo | Valor |
   |---|---|
   | Production branch | `main` |
   | Framework preset | None |
   | Build command | *(vacío)* |
   | Build output directory | `public` |
5. *Save and Deploy*. El sitio queda en `https://monitor-bcra.pages.dev` (o el nombre que elijas). Se le puede asignar un dominio propio en *Custom domains*.
6. **Probar la automatización:** en GitHub, pestaña Actions → *Actualizar datos del BCRA* → *Run workflow*. Si hubo datos nuevos, aparece un commit "Datos del BCRA al …" y Cloudflare publica una versión nueva en un minuto.

### Opción B: subida directa desde GitHub Actions (sin integración con Git)

1. En Cloudflare, crear un proyecto Pages llamado `monitor-bcra` con *Direct Upload* (o dejar que el primer deploy lo cree).
2. Crear un token de API en Cloudflare con el permiso *Account → Cloudflare Pages → Edit*.
3. En GitHub, Settings → Secrets and variables → Actions:
   - Secretos: `CLOUDFLARE_API_TOKEN` (el token) y `CLOUDFLARE_ACCOUNT_ID` (el ID de cuenta, visible en el dashboard).
   - Variable: `CF_DIRECT_UPLOAD` = `true`.
4. El mismo workflow publica con `wrangler pages deploy public` cuando hay datos nuevos, cuando se lo corre a mano o cuando se sube código a `main`.

No combinar las dos opciones: con la integración con Git activa, dejar `CF_DIRECT_UPLOAD` sin definir.

### Qué incluye para Cloudflare

| Archivo | Para qué |
|---|---|
| `wrangler.toml` | Nombre del proyecto y carpeta a publicar (`public`). |
| `public/_headers` | Cabeceras de seguridad (CSP que solo permite la API del BCRA, dolarapi, argentinadatos y Google Fonts) y caché corta para los datos (10 minutos). |
| `.github/workflows/actualizar-datos.yml` | Actualización programada de los datos y, en la opción B, la publicación. |

### Límites a tener en cuenta

- El plan gratuito de Cloudflare Pages permite 500 builds por mes; este flujo usa unos 45.
- GitHub pausa los workflows programados de repositorios públicos sin actividad durante 60 días. Los commits diarios del propio workflow deberían mantenerlo activo; si alguna vez se pausa, se reactiva desde la pestaña Actions.
- Si la API del BCRA no publica datos nuevos (feriados, demoras), el workflow termina sin commit y no hay deploy.

## Supuestos y limitaciones

- **Las reservas netas son una estimación propia.** No hay una definición oficial única. Por defecto se restan: encajes en dólares (serie 1243), el swap con China completo (130.000 M de yuanes valuados al yuan del día; renovado en agosto de 2026 hasta 2031) y el REPO con bancos (USD 1.000 M desde enero de 2025, 3.000 M desde junio de 2025, 6.000 M desde enero de 2026, refinanciado en julio de 2026 hasta 2028). Todo se puede cambiar desde la página.
- El efecto del oro se estima con 1,98 millones de onzas (editable). El del yuan supone que los 130.000 M del swap están en las reservas brutas.
- La API no detalla qué deuda se pagó cada día: los "pagos de deuda" son lecturas de las series 79 y 80, no registros oficiales de pagos.
- El tipo de cambio implícito es un ejercicio teórico, no un pronóstico.
- La serie de reservas se publica con dos días hábiles de rezago; la inflación es mensual.

## Estructura

```
bcra-monitor/
├── public/                 lo único que publica Cloudflare
│   ├── index.html          estructura y textos
│   ├── styles.css          diseño (claro y oscuro)
│   ├── app.js              carga de datos, cálculos y gráficos SVG
│   ├── favicon.svg
│   ├── _headers            cabeceras de seguridad y caché (Cloudflare)
│   └── data/
│       ├── series.json     claves e ids de las series
│       └── snapshot.json   copia de los datos (la regenera el workflow)
├── scripts/
│   └── build_snapshot.py
├── .github/workflows/actualizar-datos.yml
├── wrangler.toml
├── README.md
└── AI_MEMORY.md            contexto y decisiones para futuras sesiones con IA
```
