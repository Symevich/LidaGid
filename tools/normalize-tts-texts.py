# -*- coding: utf-8 -*-
"""Rewrite Lida narration texts for TTS: digits, dates, years and abbreviations -> words.

Output: tools/tts-texts/{ru,en}/<id>.txt (title + paragraphs, ready to send to a TTS model).
Requires: pip install num2words
"""
from __future__ import annotations

import html
import json
import re
from pathlib import Path
from num2words import num2words

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
OUT = ROOT / "tools" / "tts-texts"

MONTHS_EN = "January|February|March|April|May|June|July|August|September|October|November|December"
MONTHS_RU = "января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря"

DECADES_EN = {
    "1900s": "nineteen hundreds", "1910s": "nineteen tens", "1920s": "nineteen twenties",
    "1930s": "nineteen thirties", "1940s": "nineteen forties", "1950s": "nineteen fifties",
    "1960s": "nineteen sixties", "1970s": "nineteen seventies", "1980s": "nineteen eighties",
    "1990s": "nineteen nineties", "2000s": "two thousands", "2010s": "twenty tens",
    "2020s": "twenty twenties",
}


def spoken(obj: dict) -> str:
    """Title + plain-text paragraphs from the HTML description."""
    d = str(obj.get("description", ""))
    d = re.sub(r"</p\s*>", "\n\n", d, flags=re.I)
    d = re.sub(r"<br\s*/?>", "\n", d, flags=re.I)
    d = re.sub(r"<[^>]+>", " ", d)
    d = html.unescape(d).replace("\u00a0", " ").replace("\u2009", " ")
    lines = [re.sub(r"\s+", " ", p).strip() for p in d.split("\n")]
    return str(obj.get("title", "")).strip() + "\n\n" + "\n".join(x for x in lines if x)


# ── English ──────────────────────────────────────────────────────────────────

def en_cardinal(n: int) -> str:
    return num2words(int(n), lang="en", to="cardinal")


def en_ordinal(n: int) -> str:
    return num2words(int(n), lang="en", to="ordinal")


def en_year(y: int) -> str:
    return num2words(int(y), lang="en", to="year").replace("oh-", "oh ")


def normalize_en(text: str) -> str:
    t = text
    # abbreviations / symbols / special phrases
    t = t.replace("World War II", "World War Two")
    t = re.sub(r"\bPaul I\b", "Paul the First", t)
    t = re.sub(r"\bSt\.\s+", "Saint ", t)
    t = re.sub(r"\bSt\s+(?=(?:Petersburg|Michael|Joseph)\b)", "Saint ", t)
    t = re.sub(r"\bc\.\s*(?=\d)", "circa ", t)
    t = t.replace("30,000-strong", "thirty-thousand-strong")
    t = t.replace("USSR Academy of Sciences", "Academy of Sciences of the Soviet Union")
    t = t.replace("USSR Underwater Sports Federation", "Underwater Sports Federation of the Soviet Union")
    t = re.sub(r"\bUSA\b", "United States", t)
    t = t.replace("mid-17th to early 18th century", "mid-seventeenth to early eighteenth centuries")
    t = t.replace("headed the University of Chile in 1867–1883", "headed the University of Chile from 1867 to 1883")
    t = t.replace("In 1939–1941 he worked", "From 1939 to 1941 he worked")
    t = t.replace("in Lida in 1939–1941", "in Lida from 1939 to 1941")
    t = t.replace("only in 2022–2023 did", "only in 2022 and 2023 did")

    # dates: May 9, 1966 -> May ninth, nineteen sixty-six
    t = re.sub(
        rf"\b({MONTHS_EN})\s+(\d{{1,2}}),\s*(\d{{4}})\b",
        lambda m: f"{m.group(1)} {en_ordinal(int(m.group(2)))}, {en_year(int(m.group(3)))}",
        t,
    )
    # dates: 14 April 1941 -> April fourteenth, nineteen forty-one
    t = re.sub(
        rf"\b(\d{{1,2}})\s+({MONTHS_EN})\s+(\d{{4}})\b",
        lambda m: f"{m.group(2)} {en_ordinal(int(m.group(1)))}, {en_year(int(m.group(3)))}",
        t,
    )
    # year ranges: 1830–1831 -> eighteen thirty to eighteen thirty-one
    t = re.sub(
        r"\b(\d{4})\s*[–—-]\s*(\d{4})\b",
        lambda m: f"{en_year(int(m.group(1)))} to {en_year(int(m.group(2)))}",
        t,
    )
    # decades: 1970s -> nineteen seventies
    t = re.sub(
        r"\b(1[89]\d0|20[0-9]0)s\b",
        lambda m: DECADES_EN.get(m.group(0), en_year(int(m.group(1))) + "s"),
        t,
    )
    # ordinals: 21st, 685th, 17th century, mid-17th
    t = re.sub(r"\b(\d+)(?:st|nd|rd|th)\b", lambda m: en_ordinal(int(m.group(1))), t)
    # unit "m" -> metres
    t = re.sub(r"\b(\d+)\s+m\b", lambda m: f"{en_cardinal(int(m.group(1)))} metres", t)
    # four-digit years
    t = re.sub(r"\b(1[1-9]\d{2}|20\d{2})\b", lambda m: en_year(int(m.group(1))), t)
    # comma-separated cardinals (5,000; 30,000)
    t = re.sub(r"\b\d{1,3}(?:,\d{3})+\b", lambda m: en_cardinal(int(m.group(0).replace(",", ""))), t)
    # any remaining integers
    t = re.sub(r"\b\d+\b", lambda m: en_cardinal(int(m.group(0))), t)

    t = re.sub(r"[ \t]+", " ", t)
    t = re.sub(r" +([,.;:!?])", r"\1", t)
    t = t.replace("fourteenth Century", "fourteenth century")
    return t


# ── Russian ──────────────────────────────────────────────────────────────────

def ru_cardinal(n: int, case: str = "nominative", gender: str = "masculine") -> str:
    return num2words(int(n), lang="ru", to="cardinal", case=case, gender=gender)


def ru_ordinal(n: int, case: str = "nominative", gender: str = "masculine", plural: bool = False) -> str:
    return num2words(int(n), lang="ru", to="ordinal", case=case, gender=gender, plural=plural)


RU_PHRASES = [
    ("в 70-е годы XX века", "в семидесятые годы двадцатого века"),
    ("стилю 70-х годов XX века", "стилю семидесятых годов двадцатого века"),
    ("к 685-летию Лиды", "к шестьсот восемьдесят пятому юбилею Лиды"),
    ("21-й годовщины", "двадцать первой годовщины"),
    ("30-тысячной московской армией", "тридцатитысячной московской армией"),
    ("вес составлял 30 тонн", "вес составлял тридцать тонн"),
    ("«похудел» на 10 тонн", "«похудел» на десять тонн"),
    ("высотой 7 метров", "высотой семь метров"),
    ("около 55 метров", "около пятидесяти пяти метров"),
    ("высотой 14 м", "высотой четырнадцать метров"),
    ("под углом 76 градусов", "под углом семьдесят шесть градусов"),
    ("продолжалось 16 лет", "продолжалось шестнадцать лет"),
    ("выступают 3 полукруглые апсиды", "выступают три полукруглые апсиды"),
    ("выделил 5000 рублей", "выделил пять тысяч рублей"),
    ("около 130 научных работ", "около ста тридцати научных работ"),
    ("около 70 дней", "около семидесяти дней"),
    ("и 36 этюдов", "и тридцать шесть этюдов"),
    ("род. ", "родилась "),
    ("СССР", "Советского Союза"),
    ("США", "Соединённые Штаты Америки"),
    ("Павел I", "Павел Первый"),
    ("в XVII — начала XVIII века", "в семнадцатом — начале восемнадцатого века"),
    ("XVII — начала XVIII века", "семнадцатого — начала восемнадцатого века"),
    ("в XVII веке", "в семнадцатом веке"),
    ("в XIV веке", "в четырнадцатом веке"),
    ("В XIV веке", "В четырнадцатом веке"),
    ("XIV века", "четырнадцатого века"),
    ("В начале XVIII века", "В начале восемнадцатого века"),
    ("XX века", "двадцатого века"),
    ("1960—1970-е годы", "тысяча девятьсот шестидесятые — тысяча девятьсот семидесятые годы"),
    ("1917—1923", "тысяча девятьсот семнадцатого — тысяча девятьсот двадцать третьего годов"),
    ("гуманитарной мысли 1920-х годов", "гуманитарной мысли тысяча девятьсот двадцатых годов"),
    ("в 1933-м арестовали", "в тысяча девятьсот тридцать третьем году арестовали"),
    ("в 1966-м", "в тысяча девятьсот шестьдесят шестом году"),
    ("около 1275 — 1341", "около тысяча двести семьдесят пятого года — тысяча триста сорок первого года"),
    ("в 1960-х годах", "в тысяча девятьсот шестидесятых годах"),
]


def normalize_ru(text: str) -> str:
    t = text
    for old, new in RU_PHRASES:
        t = t.replace(old, new)

    # dates: 17 сентября 1590 года -> семнадцатого сентября тысяча пятьсот девяностого года
    def date_ru(m: re.Match) -> str:
        day = ru_ordinal(int(m.group(1)), "genitive")
        year = ru_ordinal(int(m.group(3)), "genitive")
        return f"{day} {m.group(2)} {year}{m.group(4) or ''}"

    t = re.sub(
        rf"\b(\d{{1,2}})\s+({MONTHS_RU})\s+(\d{{4}})(\s+года)?",
        date_ru,
        t,
    )

    # ranges with a trailing noun: 1797–1825 годах, 1830–1831 годов
    def range_ru(m: re.Match) -> str:
        a, b, suffix = int(m.group(1)), int(m.group(2)), m.group(3)
        if suffix == "годах":
            return f"{ru_ordinal(a, 'prepositional')} — {ru_ordinal(b, 'prepositional')} годах"
        if suffix == "годов":
            return f"{ru_ordinal(a, 'genitive')} — {ru_ordinal(b, 'genitive')} годов"
        if suffix == "год":
            return f"{ru_ordinal(a, 'genitive')} — {ru_ordinal(b, 'nominative')} год"
        return f"{ru_ordinal(a, 'genitive')} — {ru_ordinal(b, 'genitive')} годов"

    t = re.sub(r"\b(\d{4})\s*[—–-]\s*(\d{4})\s*(годах|годов|год)\b", range_ru, t)

    # parenthetical ranges and single years
    t = re.sub(
        r"\((\d{4})\s*[—–-]\s*(\d{4})\)",
        lambda m: f"({ru_ordinal(int(m.group(1)), 'genitive')} — {ru_ordinal(int(m.group(2)), 'genitive')} годов)",
        t,
    )
    t = re.sub(r"\((\d{4})\)", lambda m: f"({ru_ordinal(int(m.group(1)), 'genitive')} года)", t)

    # "с 1909 по 1911 год"
    t = re.sub(
        r"\b([Сс]) (\d{4}) по (\d{4}) год\b",
        lambda m: f"{m.group(1)} {ru_ordinal(int(m.group(2)), 'genitive')} по {ru_ordinal(int(m.group(3)), 'nominative')} год",
        t,
    )
    # year with case endings
    t = re.sub(r"\b(\d{4}) году\b", lambda m: f"{ru_ordinal(int(m.group(1)), 'prepositional')} году", t)
    t = re.sub(r"\b(\d{4}) года\b", lambda m: f"{ru_ordinal(int(m.group(1)), 'genitive')} года", t)
    t = re.sub(r"\b(\d{4}) год\b", lambda m: f"{ru_ordinal(int(m.group(1)), 'nominative')} год", t)
    t = re.sub(r"\b(\d{4})-х годах\b", lambda m: f"{ru_ordinal(int(m.group(1)), 'prepositional', plural=True)} годах", t)
    t = re.sub(r"\b(\d{4})-х годов\b", lambda m: f"{ru_ordinal(int(m.group(1)), 'genitive', plural=True)} годов", t)
    t = re.sub(r"\b(\d{4})-м\b", lambda m: ru_ordinal(int(m.group(1)), "prepositional"), t)

    t = re.sub(r"[ \t]+", " ", t)
    t = re.sub(r" +([,.;:!?])", r"\1", t)
    # keep sentence-initial capitals after number/date replacements
    t = re.sub(r"(^|[.!?…]\s+|\n)([а-яё])", lambda m: m.group(1) + m.group(2).upper(), t)
    return t


def main() -> None:
    stats = {"en": 0, "ru": 0}
    for lang, normalizer in (("en", normalize_en), ("ru", normalize_ru)):
        out_dir = OUT / lang
        out_dir.mkdir(parents=True, exist_ok=True)
        for source in ("sights", "enterprises", "people"):
            items = json.loads((DATA / f"{source}.{lang}.json").read_text(encoding="utf-8"))
            for obj in items:
                norm = normalizer(spoken(obj))
                if not norm.strip():
                    raise SystemExit(f"empty text: {lang}/{obj['id']}")
                if re.search(r"\d", norm):
                    raise SystemExit(f"digits left in {lang}/{obj['id']}: {re.findall(r'[0-9]+', norm)}")
                (out_dir / f"{obj['id']}.txt").write_text(norm + "\n", encoding="utf-8")
                stats[lang] += 1
    print("written", stats)


if __name__ == "__main__":
    main()
