#!/usr/bin/env python3
"""Descarga las series oficiales del BCRA y guarda data/snapshot.json.

La web intenta primero leer la API en vivo; este archivo es el respaldo
(y lo que se usa cuando la página corre en un entorno que bloquea pedidos
externos). Solo usa la biblioteca estándar de Python.

Uso:  python3 scripts/build_snapshot.py

Si una serie falla conserva la versión anterior; si fallan las reservas
o más de la mitad de las series, termina con error y no escribe nada.
"""
import datetime as dt
import json
import pathlib
import sys
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
CFG = json.loads((PUB / "data" / "series.json").read_text())
API = "https://api.bcra.gob.ar"
UA = {"User-Agent": "bcra-monitor/1.0", "Accept": "application/json"}


def get(url, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                raise
            print(f"  reintento {url}: {e}", file=sys.stderr)
            time.sleep(2 ** i)


def monetaria(var_id, desde, hasta):
    out, offset = [], 0
    while True:
        d = get(f"{API}/estadisticas/v4.0/monetarias/{var_id}?desde={desde}&hasta={hasta}&limit=3000&offset={offset}")
        det = d["results"][0]["detalle"] if d.get("results") else []
        out += [[x["fecha"], x["valor"]] for x in det]
        total = d["metadata"]["resultset"]["count"]
        offset += 3000
        if offset >= total or not det:
            break
    return sorted(out)


def cambiaria(code, desde, hasta):
    # La API cambiaria pagina de a 1000 registros; partimos por año.
    out = []
    y0, y1 = int(desde[:4]), int(hasta[:4])
    for y in range(y0, y1 + 1):
        a = max(desde, f"{y}-01-01")
        b = min(hasta, f"{y}-12-31")
        d = get(f"{API}/estadisticascambiarias/v1.0/Cotizaciones/{code}?fechadesde={a}&fechahasta={b}&limit=1000")
        for day in d.get("results", []):
            for x in day["detalle"]:
                if x["codigoMoneda"] == code and x["tipoPase"]:
                    out.append([day["fecha"], x["tipoPase"]])
    return sorted(out)


def externo(url):
    try:
        return get(url, tries=2)
    except Exception as e:  # noqa: BLE001
        print(f"  (opcional) no se pudo leer {url}: {e}", file=sys.stderr)
        return None


def main():
    hasta = dt.date.today().isoformat()
    desde = CFG["desde"]
    path = PUB / "data" / "snapshot.json"
    prev = json.loads(path.read_text()) if path.exists() else {"series": {}, "externos": {}}
    series, fallas = {}, []

    def tomar(key, fn):
        try:
            datos = fn()
            if not datos and prev["series"].get(key):
                raise ValueError("respuesta vacía")
            series[key] = datos
        except Exception as e:  # noqa: BLE001
            fallas.append(key)
            series[key] = prev["series"].get(key, [])
            print(f"  ERROR {key}: {e} (se conserva la versión anterior)", file=sys.stderr)

    for key, vid in CFG["monetarias"].items():
        print(f"monetaria {vid:>5} -> {key}")
        tomar(key, lambda vid=vid: monetaria(vid, desde, hasta))
    for key, code in CFG["cambiarias"].items():
        print(f"cambiaria {code} -> {key}")
        tomar(key, lambda code=code: cambiaria(code, desde, hasta))

    ext = dict(prev.get("externos", {}))
    dol = externo("https://dolarapi.com/v1/dolares")
    if dol:
        ext["dolares"] = dol
    rp = externo("https://api.argentinadatos.com/v1/finanzas/indices/riesgo-pais")
    if rp:
        ext["riesgoPais"] = [[x["fecha"], x["valor"]] for x in rp if x["fecha"] >= desde]

    # Controles: nunca publicar una copia rota.
    if not series.get("res"):
        sys.exit("ERROR: sin datos de reservas; no se escribe la copia.")
    viejo = (prev["series"].get("res") or [[""]])[-1][0]
    if series["res"][-1][0] < viejo:
        sys.exit(f"ERROR: la serie de reservas retrocedió ({series['res'][-1][0]} < {viejo}).")
    total = len(CFG["monetarias"]) + len(CFG["cambiarias"])
    if len(fallas) > total // 2:
        sys.exit(f"ERROR: fallaron {len(fallas)} de {total} series: {', '.join(fallas)}")

    if series == prev["series"] and ext == prev.get("externos"):
        print("Sin cambios en los datos.")
        return
    snap = {
        "generado": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "desde": desde,
        "series": series,
        "externos": ext,
    }
    path.write_text(json.dumps(snap, separators=(",", ":")))
    print(f"OK {path} ({path.stat().st_size/1024:.0f} KB)" + (f" · series con error: {', '.join(fallas)}" if fallas else ""))


if __name__ == "__main__":
    main()
