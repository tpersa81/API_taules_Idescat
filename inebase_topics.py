"""Curated INEbase subtopic labels derived from operation names."""

import json
import re
import sys
import unicodedata
from pathlib import Path


def norm(value):
    value = unicodedata.normalize("NFD", str(value or ""))
    value = "".join(char for char in value if unicodedata.category(char) != "Mn")
    return re.sub(r"\s+", " ", value).strip().lower()


def matches(name, *terms):
    text = norm(name)
    for term in terms:
        needle = norm(term)
        if len(needle) <= 3:
            if re.search(r"(?<!\w)" + re.escape(needle) + r"(?!\w)", text):
                return True
        elif needle in text:
            return True
    return False


def is_temporal_label(value):
    text = norm(value)
    return bool(
        re.search(r"\b(?:19|20)\d{2}\b", text)
        or re.search(r"\b\d{1,2}[/-]\d{1,2}[/-](?:19|20)?\d{2}\b", text)
        or re.search(r"\b(?:19|20)\d{2}[-/]\d{1,2}(?:[-/]\d{1,2})?\b", text)
        or re.search(r"\b(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|trimestre|semestre|curso|edicion|avance|provisional|definitivo)\b", text)
    )


def topic_for(group, name, previous=""):
    group = norm(group)
    title = norm(name)

    if group == "mercado laboral":
        rules = [
            ("Discapacidad y mercado laboral", ("discapacidad", "integracion laboral")),
            ("Salarios y costes laborales", ("salarios", "salario", "coste laboral", "costes laborales", "estructura salarial", "decila salarial")),
            ("Actividad, ocupación y paro", ("poblacion activa", "actividad", "ocupacion", "paro", "empleo", "encuesta de fuerza de trabajo")),
        ]
    elif group == "agricultura y medio ambiente":
        rules = [
            ("Agricultura", ("agricola", "agrario", "explotaciones agricolas")),
            ("Agua", ("agua", "saneamiento")),
            ("Cuentas ambientales", ("cuenta ", "cuentas ", "indicadores ambientales")),
            ("Residuos y protección ambiental", ("residuos", "proteccion medioambiental")),
        ]
    elif group == "ciencia y tecnologia":
        rules = [
            ("Tecnologías de la información y la comunicación", ("tic", "tecnologias de informacion", "tecnologias de la informacion")),
            ("Innovación", ("innovacion",)),
            ("Investigación y desarrollo", ("i+d", "investigacion", "biotecnologia", "alta tecnologia")),
        ]
    elif group == "clasificaciones estadisticas":
        rules = [
            ("Actividades económicas (CNAE)", ("cnae",)),
            ("Ocupaciones (CNO)", ("cno",)),
            ("Educación (CNED)", ("cned",)),
            ("Productos (CPA)", ("cpa",)),
        ]
    elif group == "demografia y poblacion":
        rules = [
            ("Fenómenos demográficos", ("migracion", "inmigrante", "variaciones residenciales", "mnp:", "movimiento natural", "nacimientos", "matrimonios", "defunciones", "fecundidad", "mortalidad", "demograficos basicos", "defunciones semanales")),
            ("Padrón", ("padron", "nomenclator", "relacion de municipios", "alteraciones de los municipios", "apellidos", "nombres mas frecuentes", "residentes")),
            ("Cifras de población y Censos demográficos", ("cifra", "poblacion", "censo", "hogar", "proyeccion", "caracteristicas esenciales")),
        ]
    elif group == "economia":
        rules = [
            ("Contabilidad nacional y cuentas", ("contabilidad", "cuentas trimestrales", "cuentas anuales", "cuenta satelite", "tabla de pensiones")),
            ("Finanzas, crédito e inmobiliario", ("financ", "monetari", "hipotecas", "derechos de la propiedad", "ejecuciones hipotecarias", "impagados", "quiebra", "concursal", "ventas a plazos")),
            ("Coyuntura empresarial", ("cifra de negocios", "stocks y existencias", "confianza empresarial", "coyuntural")),
            ("Empresas y demografía empresarial", ("empresa", "empresas", "empresarial", "sociedades mercantiles", "filiales", "dirce", "cadenas de valor")),
        ]
    elif group == "industria, energia y construccion":
        rules = [
            ("Construcción y vivienda", ("construccion", "vivienda", "materiales", "mano de obra")),
            ("Energía", ("energia", "energeticos")),
            ("Industria", ("industrial", "industria", "produccion", "pedidos")),
        ]
    elif group == "nivel y condiciones de vida (ipc)":
        rules = [
            ("Precios de consumo y vivienda", ("ipc", "precios de consumo", "garantia de competitividad", "arrendamientos", "precios de la vivienda")),
            ("Calidad de vida, renta y ciudades", ("indicadores urbanos", "atlas de distribucion", "calidad de vida", "imcv")),
            ("Condiciones de vida y hogares", ("condiciones de vida", "presupuestos familiares", "sin hogar", "empleo del tiempo", "panel de hogares")),
        ]
    elif group == "servicios":
        rules = [
            ("Sector servicios", ("comercio internacional de servicios",)),
            ("Comercio", ("comercio",)),
            ("Transporte", ("transporte", "ferroviario", "taxi", "turismos de servicio publico")),
            ("Turismo", ("turismo", "turistic", "hotel", "campings", "apartamentos turisticos", "alojamientos", "albergues", "agencias de viajes", "viajeros en establecimientos", "viajeros en acampamentos")),
            ("Sector servicios", ("servicios", "sector servicios", "suministro", "modos de suministro", "stec", "audiovisuales", "personales", "tecnicos", "postales", "limpieza", "informaticos")),
        ]
    elif group == "sociedad":
        rules = [
            ("Educación y cultura", ("educacion", "enseñanza", "universitaria", "universidad", "aprendizaje", "estudiantes", "bibliotecas", "libros", "editorial", "acceso a la universidad")),
            ("Salud y discapacidad", ("salud", "morbilidad", "sanitarios", "discapacidad", "defunciones segun la causa", "suicidio", "hospitalarios", "establecimientos sanitarios")),
            ("Justicia y seguridad", ("condenada", "nulidades", "separaciones", "divorcios", "violencia", "juzgados", "litigios", "contencioso")),
            ("Procesos electorales", ("electoral", "censo electoral")),
            ("Indicadores sociales", ("indicadores sociales",)),
        ]
    elif group == "sintesis estadistica":
        rules = [
            ("Indicadores y paneles", ("indicadores", "panel")),
            ("Publicaciones estadísticas", ("boletin", "síntesis", "sintesis")),
        ]
    else:
        rules = []

    for label, terms in rules:
        if matches(title, *terms):
            return label

    # Keep useful editorial subtopics for groups whose old labels are curated.
    previous_norm = norm(previous)
    if previous and not is_temporal_label(previous_norm):
        return previous

    return {
        "agricultura y medio ambiente": "Otras operaciones medioambientales",
        "ciencia y tecnologia": "Ciencia y tecnología",
        "demografia y poblacion": "Padrón",
        "economia": "Otras estadísticas económicas",
        "industria, energia y construccion": "Industria",
        "nivel y condiciones de vida (ipc)": "Condiciones de vida y hogares",
        "servicios": "Sector servicios",
        "sociedad": "Otras estadísticas sociales",
        "sintesis estadistica": "Publicaciones estadísticas",
    }.get(group, "Otros")


def main(path):
    target = Path(path)
    records = json.loads(target.read_text(encoding="utf-8"))
    for record in records:
        record["topic"] = topic_for(record.get("group", ""), record.get("name", ""), record.get("topic", ""))
    target.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data/inebase-navigation.json")
