"""Tests for medicine_catalogue.py: real shapes from the register, cleaned."""

import unittest

from medicine_catalogue import build, card_and_pack, clean_name, clean_strength, count_marks, starter_marks


def product(**over):
    """One product of the register, with the parts a test wants to change."""
    one = {
        "product_id": 1,
        "product_name": "Lomez Capsules 20 mg##",
        "ingredient_name": "Omeprazole",
        "strength": "20 mg",
        "form_name": "Capsule",
        "pack_size": "2 x 7&#039;s (in blisters)",
        "composition": "",
        "product_category_id": 1,
        "status": "Active",
    }
    one.update(over)
    return one


class TestCatalogue(unittest.TestCase):
    """What the pharmacy will see."""

    def test_a_brand_is_cleaned(self):
        """The marks, the strength and the form come off the name."""
        line = build([product()])[0]
        self.assertEqual((line["name"], line["strength"]), ("Lomez", "20 mg"))
        self.assertEqual((line["unit"], line["per_card"], line["per_pack"]), ("capsule", 7, 14))

    def test_names(self):
        """Letters standing for words stay; a number in a name stays."""
        self.assertEqual(clean_name("AMAKIN TRAMADOL 100 mg capsule $2"), "Amakin Tramadol")
        self.assertEqual(clean_name("Tabalon 400 Tablet## (check dosage form)"), "Tabalon 400")

    def test_strengths(self):
        """Parts with one measure are joined; an unclear one stays empty."""
        self.assertEqual(clean_strength("50 mg; 850 mg"), "50/850 mg")
        self.assertEqual(clean_strength("0.05%"), "0.05%")
        self.assertEqual(clean_strength("see Composition"), "")

    def test_the_total_on_the_box(self):
        """500 and 125 are sold as 625, but never a total that is wrong."""
        both = product(product_name="Glamentin 625 mg Tablets", strength="500 mg; 125 mg", form_name="Tablet")
        self.assertEqual(build([both])[0]["strength"], "625 mg")
        wrong = product(product_name="Deemaler 80 mg Tablets", strength="80 mg; 480 mg", form_name="Tablet")
        self.assertEqual(build([wrong])[0]["strength"], "80/480 mg")

    def test_packs(self):
        """Loose tablets in a bottle are not on a card."""
        self.assertEqual(card_and_pack("10 x 10's (in blisters)"), (10, 100))
        self.assertEqual(card_and_pack("1 x 500's (in a jar)"), (None, 500))
        self.assertEqual(card_and_pack("various"), (None, None))

    def test_each_bottle_size_is_its_own_line(self):
        """100 ml and 200 ml have two prices, so they are two lines."""
        syrup = product(product_name="Zed Syrup", form_name="Syrup", strength="5 mg/5 mL", pack_size="100 mL; 200 mL")
        self.assertEqual(
            [line["strength"] for line in build([syrup])], ["5 mg/5 ml syrup, 100 ml", "5 mg/5 ml syrup, 200 ml"]
        )

    def test_animal_medicines_are_left_out(self):
        """And so is anything no longer approved."""
        self.assertEqual(build([product(product_category_id=6)]), [])
        self.assertEqual(build([product(product_name="Fowl Cholera Vaccine")]), [])
        self.assertEqual(build([product(status="Expired")]), [])

    def test_the_same_thing_twice_is_one_line(self):
        """Two companies with different packs: one line, and no pack size."""
        lines = build([product(), product(product_id=2, pack_size="10 x 10's")])
        self.assertEqual(len(lines), 1)
        self.assertEqual(lines[0]["per_pack"], "")

    def test_prescription_only_follows_the_majority(self):
        """One odd mark does not turn paracetamol into a prescription."""
        many = [
            product(product_id=n, product_name=f"Brand{n} Tablet", form_name="Tablet", ingredient_name="Paracetamol")
            for n in range(6)
        ]
        for one in many:
            one["marketing_category_id"] = 2
        many[0]["marketing_category_id"] = 1
        self.assertFalse(any(line["prescription_only"] for line in build(many)))

    def test_a_single_product_keeps_its_own_mark(self):
        """With nothing to compare to, the register's own mark is used."""
        self.assertTrue(build([product(marketing_category_id=1)])[0]["prescription_only"])
        self.assertFalse(build([product(marketing_category_id=2)])[0]["prescription_only"])

    def test_everyday_things_are_not_marked(self):
        """Vitamins and iron are not, but a vitamin injection is."""
        iron = product(ingredient_name="Ferrous Sulphate; Folic Acid", marketing_category_id=1)
        self.assertFalse(build([iron])[0]["prescription_only"])
        shot = product(ingredient_name="Vitamin B12", form_name="Injection", pack_size="2 mL", marketing_category_id=1)
        self.assertTrue(all(line["prescription_only"] for line in build([shot])))

    def test_our_starter_list_gets_the_mark(self):
        """By the medicine, whatever its salt, or by our own short list."""
        two = [product(product_id=n, ingredient_name="Tramadol Hydrochloride", marketing_category_id=1) for n in (1, 2)]
        sql = "('Tramadol', '50 mg', 'capsule', 'medicine'), ('Morphine', null, 'ampoule', 'medicine'),"
        sql += "('Honey', null, 'bottle', 'medicine')"
        self.assertEqual(starter_marks(sql, count_marks(two)), [("morphine", "ampoule"), ("tramadol", "capsule")])


if __name__ == "__main__":
    unittest.main()
