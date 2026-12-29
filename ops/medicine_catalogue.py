"""Turn NAFDAC's public register into amaraMED's big medicine list.

What: reads the pages saved from the NAFDAC Greenbook (Nigeria's register of
approved products, https://greenbook.nafdac.gov.ng) and writes one clean line
for each thing a pharmacy sells: name, what is in it, strength, unit, and how
many are on a card and in a pack.

Why: Anthony, 2026-12-29 (request 374): "populate it with as much medicines as
possible... they have no need of entering the name".

Never: keep a company's phone, email or address from the register, or guess a
strength. What the register does not say stays empty.

Usage:  python3 ops/medicine_catalogue.py <folder of saved pages> <out.csv or out.sql>
        A .sql file is the migration that fills private.medicine_catalogue.
"""

import csv
import glob
import html
import json
import re
import sys

# ===== 1. What we leave out =====

# Animal medicines (category 6), and animal vaccines filed among human ones.
ANIMAL = re.compile(
    r"avian|fowl|poultry|newcastle|gumboro|bursal|marek|bovine|canine|feline|swine|"
    r"veterinary|livestock|rabisin|poulvac|cevac|nobilis|aquatic|cattle|chicken",
    re.IGNORECASE,
)
# Machines and implants, which a pharmacy does not sell over the counter.
MACHINES = re.compile(
    r"analy[sz]er|bone (plate|screw)|orthop.?edic implant|dialys|surgical mesh|"
    r"staining|ultrasound (machine|scanner)|x-ray|ventilator|pacemaker|stent",
    re.IGNORECASE,
)

# ===== 2. The words a form is known by, and the unit it is sold in =====

# Each pair: a pattern found in the register's form, then our unit.
# The order matters: the first pattern that fits wins.
UNITS = [
    (r"vaginal tablet|vaginal capsule|pessary", "pessary"),
    (r"suppositor", "suppository"),
    (r"capsule", "capsule"),
    (r"tablet|caplet|lozenge|bolus", "tablet"),
    (r"inhalation|aerosol|inhaler", "inhaler"),
    (r"patch|implant|intrauterine", "piece"),
    (r"kit", "kit"),
    (r"cream|gel|ointment", "tube"),
    (r"(powder|concentrate|freeze).*(infusion|injection)", "vial"),
    (r"infusion$", "bottle"),
    (r"inject|infusion|freeze-dried|intravitreal|concentrate", "vial"),
    (r"syrup|suspension|solution|liquid|drops|lotion|elixir|tonic|spray|gargle|mouthwash", "bottle"),
    (r"shampoo|liniment|expectorant|emulsion|nebuliser", "bottle"),
    (r"powder|granules", "sachet"),
]
# Words at the end of a brand name that only say the form or the standard.
TAIL = re.compile(
    r"[\s,\-]*\b(film[- ]coated|coated|dispersible|chewable|effervescent|soft ?gel(atin)?|hard|"
    r"extended[- ]release|prolonged[- ]release|modified[- ]release|sustained[- ]release|"
    r"tablets?|caplets?|capsules?|cream|gel|ointment|lotion|syrup|suspension|solution|liquid|"
    r"injections?|infusion|elixir|suppositor(y|ies)|pessar(y|ies)|powder|for|oral|topical|"
    r"intravenous|i\.?v\.?|i\.?m\.?|usp|b\.?p\.?|ip|ph\.? ?eur\.?|w/w|w/v|v/v|eye|ear|nasal|drops?|spray|vaginal|and|"
    r"dry|vial|ampoules?|vaccine)\s*$",
    re.IGNORECASE,
)
# An amount with its measure: 500 mg, 0.05%, 100 mg/5 mL, 300,000 IU.
NUMBER = r"\d[\d,]*(?:\.\d+)?"
MEASURE = r"(?:mg|mcg|µg|g|iu|i\.u\.?|units?|mu|mmol|ml|l|%)"
AMOUNT = re.compile(
    rf"{NUMBER}(?:\s*{MEASURE})?(?:\s*[/+]\s*{NUMBER}(?:\s*{MEASURE})?)*\s*{MEASURE}"
    rf"(?:\s*/\s*(?:{NUMBER}\s*)?(?:ml|g|dose|actuation|vial|tablet|capsule))?(?![A-Za-z])",
    re.IGNORECASE,
)
# The editors' own notes left in brackets: "(no NRN)", "(strength format)".
NOTE = re.compile(
    r"\([^)]*(nrn|smpc|strength format|check|applicant|mfr|incomplete|pending|duplicate|spelling|needs info|updates needed|brand name)[^)]*\)",
    re.IGNORECASE,
)


# ===== 3. Small cleaners =====


def tidy(text):
    """Turn web codes into letters, straighten quotes, and keep single spaces."""
    text = html.unescape(html.unescape(text or ""))
    text = text.replace("’", "'").replace("‘", "'").replace("`", "'").replace("×", "x")
    return re.sub(r"\s+", " ", text).strip()


def calm(name):
    """AMAKIN TRAMADOL becomes Amakin Tramadol. Short words (HMA, ORS) stand
    for longer ones, so they stay in capitals, and so does a one word name."""
    words = name.split()
    if len(words) < 2 or not name.isupper():
        return name
    return " ".join(word if len(word) <= 3 else word.capitalize() for word in words)


def clean_name(raw):
    """Take the marks, the strength and the form off a brand name."""
    name = tidy(raw)
    name = close_bracket(NOTE.sub(" ", name))
    # "$2", "##", "**", "@@" and "_" are the register's own marks.
    name = re.sub(r"\$\s?\d*|[#*@_®™]+", " ", name)
    name = re.sub(r"\s+", " ", name).strip(" ,.-;:")
    whole = name
    name = AMOUNT.sub(" ", name)
    name = re.sub(r"\(\s*[/,+\s]*\)|\s+/\s+", " ", name)
    # Take the last word off again and again while it only names the form.
    while True:
        name = re.sub(r"\s+", " ", name).strip(" ,.-;:/+&")
        shorter = TAIL.sub("", name)
        if shorter == name:
            break
        name = shorter
    # A name shouted in capitals is written the usual way.
    whole, name = calm(whole), calm(name)
    # Nothing much left, or a bracket cut in half: keep the name as it was.
    if len(re.sub(r"[^A-Za-z]", "", name)) < 3 or name.count("(") != name.count(")"):
        return whole
    return name


def close_bracket(name):
    """The register cuts long names at 100 letters. Drop a bracket cut in half."""
    if name.count("(") > name.count(")"):
        cut = name[: name.rindex("(")].strip(" ,.-;:")
        # Still uneven (a bracket inside a bracket): cut at the first one.
        if cut.count("(") > cut.count(")"):
            cut = cut[: cut.index("(")].strip(" ,.-;:")
        return cut or name
    return name


def clean_measure(text):
    """Write 500mg as 500 mg, and mL as ml, the way our list does."""
    text = tidy(text)
    text = re.sub(r"(\d)\s*(mg|mcg|µg|g|iu|ml|l|units?|mu)\b", r"\1 \2", text, flags=re.IGNORECASE)
    text = re.sub(r"\s*/\s*", "/", text)
    text = re.sub(r"/(vial|ampoule|tablet|capsule|sachet)\b", "", text, flags=re.IGNORECASE)
    text = re.sub(r"/metered-dose", "/dose", text, flags=re.IGNORECASE)
    for wrong, right in [("ml", "ml"), ("mg", "mg"), ("mcg", "mcg"), ("iu", "IU")]:
        text = re.sub(rf"\b{wrong}\b", right, text, flags=re.IGNORECASE)
    return re.sub(r"\s*%\s*(w/w|w/v|v/v)?", "% ", text).strip()


def clean_strength(raw):
    """Join "500 mg; 125 mg" into "500/125 mg". Unclear ones answer ''."""
    text = clean_measure(raw)
    if not re.search(r"\d", text) or re.search(r"composition|pending", text, re.IGNORECASE):
        return ""
    parts = [part.strip() for part in text.split(";") if part.strip()]
    if len(parts) > 3:
        return ""
    # split "500 mg" into the number and the measure, to compare measures
    pairs = [re.match(rf"^({NUMBER})\s*(.*)$", part) for part in parts]
    if all(pairs) and len({pair.group(2) for pair in pairs}) == 1:
        joined = "/".join(pair.group(1) for pair in pairs) + " " + pairs[0].group(2)
        return joined.replace(" %", "%").strip()
    return " + ".join(parts)


def clean_ingredients(raw):
    """Keep "Amoxicillin" and drop its salt in brackets."""
    text = tidy(raw)
    if re.fullmatch(r"(nil|na|n/a|medical device|herbals?|see composition|)", text, re.IGNORECASE):
        return ""
    parts = [re.sub(r"\([^)]*\)", "", part).strip() for part in text.split(";")]
    parts = [part for part in parts if part]
    return "" if len(parts) > 4 else " + ".join(parts)[:160]


# ===== 4. The unit, the form words, and the pack =====


def unit_of(form, pack):
    """Say what one unit is: a tablet, a bottle, a vial and so on."""
    form = form.lower()
    pack = pack.lower()
    for pattern, unit in UNITS:
        if re.search(pattern, form):
            if unit == "vial" and "ampoul" in pack and "vial" not in pack:
                return "ampoule"
            if unit == "vial" and re.search(r"pre-?filled|pen|cartridge", pack):
                return "piece"
            if unit in ("sachet", "bottle") and "sachet" in pack:
                return "sachet"
            if unit == "sachet":
                return "bottle" if re.search(r"bottle|ml|jar", pack) else "sachet"
            if unit == "tube" and re.search(r"bottle|jar", pack):
                return "bottle" if "bottle" in pack else "piece"
            return unit
    return ""


def form_words(form, unit):
    """The word that tells a cream from a gel. Tablets need none."""
    form = form.lower()
    if unit in ("tablet", "capsule"):
        for special in ("dispersible", "chewable", "effervescent", "lozenge"):
            if special in form:
                return special + (" tablet" if special != "lozenge" else "")
        return ""
    words = [
        ("eye ointment", "eye ointment"),
        ("ear/eye", "eye and ear drops"),
        ("eye", "eye drops"),
        ("ophthalmic", "eye drops"),
        ("ear", "ear drops"),
        ("nasal drops", "nasal drops"),
        ("nasal", "nasal spray"),
        ("infusion", "infusion"),
        ("inject", "injection"),
        ("vitreal", "injection"),
        ("freeze", "injection"),
        ("suspension/drops", "drops"),
        ("solution/drops", "drops"),
    ]
    for pattern, word in words:
        if pattern in form:
            # "infusion" first, unless it is for injection too
            return "injection" if word == "infusion" and "inject" in form else word
    for word in (
        "suspension syrup cream ointment gel lotion drops elixir spray shampoo mouthwash "
        "liniment solution liquid tonic granules powder patch"
    ).split():
        if word in form:
            return word
    return ""


def card_and_pack(pack):
    """Read "3 x 10's" as 10 a card and 30 a pack. Unclear: (None, None)."""
    first = re.split(r"[;,&]| and ", pack)[0]
    found = re.match(r"^\s*(\d+)\s*x\s*(\d+)(?:\s*x\s*(\d+))?\s*(?:'?s\b|\(|tab|cap|$)", first, re.IGNORECASE)
    if not found:
        return None, None
    numbers = [int(number) for number in found.groups() if number]
    total = 1
    for number in numbers:
        total = total * number
    loose = re.search(r"bottle|jar|container|\btub\b", pack, re.IGNORECASE)
    card = numbers[-1]
    if total < 1 or total > 100000:
        return None, None
    # Tablets loose in a bottle, or 500 together, are not on a card.
    return (None if loose or card > 60 or card < 1 else card), total


def sizes_of(pack):
    """Every bottle or tube size named: ['60 ml', '100 ml'], at most 4."""
    # A vial's water for injection is not a size of its own.
    pack = re.sub(r"\+.*", "", pack)
    found = re.findall(rf"({NUMBER})\s*(ml|litres?|l|g|kg)\b", pack, re.IGNORECASE)
    sizes = []
    for number, measure in found:
        measure = "L" if measure.lower().startswith("l") else measure.lower()
        size = f"{number} {measure}"
        if size not in sizes:
            sizes.append(size)
    return sizes if len(sizes) <= 4 else []


SUPPLY_UNITS = [
    (r"glove|diaper|pad\b|pads|liner|wipe|condom|mask|lancet|strip|swab|plaster", "pack"),
    (r"saniti[sz]er|disinfectant|lubricant|ethanol|gel\b|spirit", "bottle"),
    (r"gauze|bandage|cotton", "roll"),
    (r"\btests?\b|kit", "kit"),
]


# ===== 5. One product becomes one line, or one for each size =====


def lines_of(product):
    """Answer the clean lines for one product of the register."""
    raw_name = tidy(product["product_name"])
    ingredient_raw = tidy(product["ingredient_name"])
    form = tidy(product["form_name"])
    pack = tidy(product["pack_size"])
    everything = f"{raw_name} {ingredient_raw} {product['composition'] or ''}"
    if product["product_category_id"] == 6 or ANIMAL.search(f"{raw_name} {ingredient_raw}"):
        return []
    if re.search(r"for (animal|veterinary) use", everything, re.IGNORECASE):
        return []
    supply = product["product_category_id"] in (5, 12) or form in ("NA", "")
    if supply and MACHINES.search(f"{raw_name} {ingredient_raw}"):
        return []

    line = {"kind": "supply" if supply else "medicine", "per_card": "", "per_pack": ""}
    line["ingredient"] = clean_ingredients(ingredient_raw)

    # --- a supply: the name stays whole, because its size is part of it ---
    if supply:
        name = re.sub(r"\s+", " ", re.sub(r"\$\s?\d*|[#*@_®™]+", " ", close_bracket(NOTE.sub(" ", raw_name))))
        name = name.strip(" ,.-;:")
        line["name"] = calm(name)
        line["strength"] = ""
        line["unit"] = "piece"
        for pattern, unit in SUPPLY_UNITS:
            if re.search(pattern, f"{ingredient_raw} {name}", re.IGNORECASE):
                line["unit"] = unit
                break
        lines = [line]
        if line["unit"] == "bottle" and sizes_of(pack):
            lines = [dict(line, strength=size) for size in sizes_of(pack)]
        return [one for one in lines if 2 <= len(one["name"]) <= 120]

    # --- a medicine ---
    line["name"] = clean_name(raw_name)
    unit = unit_of(form, pack)
    if not unit or not 2 <= len(line["name"]) <= 120:
        return []
    line["unit"] = unit
    strength = clean_strength(product["strength"])
    # Two medicines in one: people say the total on the box (Glamentin 625 mg
    # for 500 and 125). Used only when the parts really add up to it.
    on_the_box = AMOUNT.search(raw_name)
    if on_the_box and re.fullmatch(r"[\d.]+(/[\d.]+)+ mg", strength):
        total = sum(float(number) for number in strength[:-3].split("/"))
        if clean_measure(on_the_box.group(0)) == f"{total:g} mg":
            strength = f"{total:g} mg"
    word = form_words(form, unit)
    # Salts to mix with water are measured in grams: a sachet, not a bottle.
    if unit == "bottle" and re.search(r"\d\s*g\b", pack) and not re.search(r"\d\s*ml\b|bottle", pack, re.IGNORECASE):
        unit = line["unit"] = "sachet"
    if unit in ("tablet", "capsule", "suppository", "pessary"):
        card, total = card_and_pack(pack)
        line["per_card"], line["per_pack"] = card or "", total or ""
        sizes = [""]
    elif unit in ("bottle", "tube", "vial", "ampoule"):
        sizes = sizes_of(pack) or [""]
    else:
        sizes = [""]
    lines = []
    for size in sizes:
        # The size is left off when the strength already says it: "80 mg/4 ml".
        text = " ".join(piece for piece in (strength, word) if piece)
        if size and size not in strength:
            text = f"{text}, {size}" if text else size
        lines.append(dict(line, strength=text if len(text) <= 60 else word))
    return lines


# ===== 5b. Prescription only =====
# Only the medicines nobody doubts: the strictly controlled ones, such as
# tramadol and codeine. Anthony, 2026-12-29: "if you are not certain... just
# leave it like that. The pharmacy always knows which is which." So an
# antibiotic carries no mark, although the register calls it prescription only.
# build() stops if the register itself does not agree with one of these.
CONTROLLED = re.compile(
    r"codeine|tramadol|tapentadol|morphine|pethidine|fentanyl|oxycodone|buprenorphine|pentazocine"
    r"|(di|brom|lor|clon|nitr|flunitr)azepam|alprazolam|midazolam|ketamine|phenobarbit|thiopental|methylphenidate"
    r"|rohypnol|lexotan|valium",
    re.IGNORECASE,
)


def is_controlled(name, ingredient):
    """True when the name, or what is in it, is a strictly controlled medicine."""
    return bool(CONTROLLED.search(f"{name} {ingredient}"))


def starter_marks(starter_sql):
    """Which lines of our own starter list are prescription only: their names."""
    names = re.findall(r"\('((?:[^']|'')*)', (?:'(?:[^']|'')*'|null), '\w+', 'medicine'\)", starter_sql)
    return sorted({name.replace("''", "'").lower() for name in names if CONTROLLED.search(name)})


# ===== 6. All of them: joined, without repeats, A to Z =====


def build(products):
    """Join the products into one list, one line for each name and strength."""
    kept = {}
    for product in products:
        # Only what may be sold today.
        if product["status"] not in ("Active", "Ongoing Renewal"):
            continue
        for line in lines_of(product):
            controlled = line["kind"] == "medicine" and is_controlled(line["name"], line["ingredient"])
            # Mark 2 in the register means "Over-the-counter (OTC)".
            if controlled and str(product.get("marketing_category_id")) == "2":
                raise ValueError(f"The register calls {line['name']} over the counter: look at CONTROLLED again")
            line["prescription_only"] = controlled
            key = (line["name"].lower(), line["strength"].lower())
            # A tablet and a capsule of one name and strength: say which.
            if key in kept and kept[key]["unit"] != line["unit"]:
                line["strength"] = f"{line['strength']} {line['unit']}".strip()
                key = (line["name"].lower(), line["strength"].lower())
            if key not in kept:
                kept[key] = line
                continue
            # The same thing from another company. Different packs: say none.
            for field in ("per_card", "per_pack"):
                if kept[key][field] != line[field]:
                    kept[key][field] = ""
    return sorted(kept.values(), key=lambda line: (line["name"].lower(), line["strength"].lower()))


STARTER_LIST = "supabase/migrations/20261208130000_starter_list.sql"
FIELDS = ["name", "ingredient", "strength", "unit", "kind", "per_card", "per_pack", "prescription_only"]


def sql_value(value):
    """Write one value the way SQL reads it: 'text' with '' for a quote."""
    if value == "":
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    return "'" + value.replace("'", "''") + "'"


def sql_file(lines, file_name, starters):
    """The migration that puts every line into the database."""
    text = [
        "-- " + "=" * 77,
        f"-- {file_name}",
        "--",
        f"-- What this is: {len(lines)} lines for the big medicine list, made by",
        "-- ops/medicine_catalogue.py from NAFDAC's public register (the Greenbook,",
        "-- https://greenbook.nafdac.gov.ng, read 2026-12-29). Product facts only.",
        "--",
        "-- Why: Anthony, 2026-12-29 (request 374): a pharmacy should not type names.",
        "--",
        "-- Never: edit this file by hand. Change the script and make a new one.",
        "-- " + "=" * 77,
        "",
    ]
    # 500 lines in each insert, so no single statement is too long.
    for start in range(0, len(lines), 500):
        text.append(f"insert into private.medicine_catalogue ({', '.join(FIELDS)}) values")
        rows = ["  (" + ", ".join(sql_value(line[field]) for field in FIELDS) + ")" for line in lines[start : start + 500]]
        text.append(",\n".join(rows))
        text.append("on conflict do nothing;\n")
    text.append("-- Our own starter lines that are prescription only.")
    text.append("update private.medicine_catalogue c set prescription_only = true")
    text.append("where lower(c.name) in (" + ", ".join(sql_value(name) for name in starters) + ");\n")
    text.append("-- The lines already on a pharmacy's list. Nobody did this by hand, so it")
    text.append("-- does not go in anybody's activity log.")
    text.append("alter table public.medicines disable trigger medicines_activity;")
    text.append("update public.medicines set prescription_only = true")
    text.append("where private.is_prescription_only(name, strength);")
    text.append("alter table public.medicines enable trigger medicines_activity;\n")
    return "\n".join(text)


def main():
    """Read the saved pages, build the list, and write it as a CSV file."""
    folder, out = sys.argv[1], sys.argv[2]
    products = {}
    for path in sorted(glob.glob(f"{folder}/p*.json")):
        with open(path, encoding="utf-8") as page:
            for product in json.load(page):
                products[product["product_id"]] = product
    lines = build(products.values())
    with open(out, "w", newline="", encoding="utf-8") as sheet:
        if out.endswith(".sql"):
            with open(STARTER_LIST, encoding="utf-8") as starter:
                starters = starter_marks(starter.read())
            sheet.write(sql_file(lines, out.split("/")[-1], starters))
        else:
            writer = csv.DictWriter(sheet, FIELDS, lineterminator="\n")
            writer.writeheader()
            writer.writerows(lines)
    print(f"{len(products)} products read, {len(lines)} lines written")


if __name__ == "__main__":
    main()
