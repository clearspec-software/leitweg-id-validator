import json
import os
import re
import subprocess
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "python"))

import leitweg_validator as lv  # noqa: E402


class TestLeitwegValidator(unittest.TestCase):
    def test_valid_municipal_leitweg_id(self) -> None:
        res = lv.validate_leitweg_id("04011000-1234512345-06")
        self.assertTrue(res["valid"])
        self.assertEqual(res["normalized"], "04011000-1234512345-06")
        self.assertEqual(res["grob"], "04011000")
        self.assertEqual(res["fein"], "1234512345")
        self.assertEqual(res["checkDigits"], "06")
        self.assertEqual(res["expectedCheckDigits"], "06")
        self.assertEqual(res["level"], "municipality")
        self.assertIsNone(res["error"])

    def test_valid_federal_leitweg_id(self) -> None:
        res = lv.validate_leitweg_id("991-12345-73")
        self.assertTrue(res["valid"])
        self.assertEqual(res["level"], "federal")

    def test_valid_state_alphanumeric_fein(self) -> None:
        res = lv.validate_leitweg_id("02-AB12C34-23")
        self.assertTrue(res["valid"])
        self.assertEqual(res["grob"], "02")
        self.assertEqual(res["fein"], "AB12C34")
        self.assertEqual(res["level"], "state")

    def test_valid_district_level_leitweg_id(self) -> None:
        full_id = lv.format_leitweg_id("05315", "998877")
        res = lv.validate_leitweg_id(full_id)
        self.assertTrue(res["valid"])
        self.assertEqual(res["level"], "district")

    def test_valid_two_part_leitweg_id_without_fein(self) -> None:
        res = lv.validate_leitweg_id("04011000-45")
        self.assertTrue(res["valid"])
        self.assertIsNone(res["fein"])
        self.assertEqual(res["checkDigits"], "45")

    def test_normalizes_whitespace_and_lowercase(self) -> None:
        res = lv.validate_leitweg_id("  02-ab12c34-23 \n")
        self.assertTrue(res["valid"])
        self.assertEqual(res["normalized"], "02-AB12C34-23")

    def test_rejects_tampered_check_digits(self) -> None:
        res = lv.validate_leitweg_id("04011000-1234512345-07")
        self.assertFalse(res["valid"])
        self.assertEqual(res["checkDigits"], "07")
        self.assertEqual(res["expectedCheckDigits"], "06")
        self.assertIn("Mod-97-10", res["error"])

    def test_rejects_tampered_body(self) -> None:
        res = lv.validate_leitweg_id("04011000-1234512346-06")
        self.assertFalse(res["valid"])
        self.assertNotEqual(res["checkDigits"], res["expectedCheckDigits"])

    def test_rejects_malformed_leitweg_ids(self) -> None:
        invalid_samples = [
            None,
            12345,
            "",
            "   ",
            "1-12",
            "0401100012345-12",
            "04011000-12345-1",
            "04011000-ABC_123-06",
            "04011000-A-B-06",
            f"04011000-{'A' * 31}-06",
        ]
        for sample in invalid_samples:
            res = lv.validate_leitweg_id(sample)
            self.assertFalse(res["valid"], f"Expected invalid for {sample!r}")
            self.assertIsNotNone(res["error"])

    def test_roundtrip_compute_and_format(self) -> None:
        vectors = [
            ("991", "12345"),
            ("993", "BUND2027"),
            ("11", "SENAT01"),
            ("05315", "KASSE99"),
            ("04011000", "1234512345"),
            ("04011000", None),
            ("091620000000", "MUNICH2027"),
        ]
        for grob, fein in vectors:
            full = lv.format_leitweg_id(grob, fein)
            body = f"{grob}-{fein}" if fein else grob
            self.assertEqual(full, f"{body}-{lv.compute_leitweg_check_digits(body)}")
            self.assertTrue(lv.validate_leitweg_id(full)["valid"])

    def test_compute_raises_on_invalid_body(self) -> None:
        with self.assertRaises(TypeError):
            lv.compute_leitweg_check_digits(12345)  # type: ignore[arg-type]
        with self.assertRaises(ValueError):
            lv.compute_leitweg_check_digits("1")
        with self.assertRaises(ValueError):
            lv.compute_leitweg_check_digits("04011000-BAD_CHAR")

    def test_valid_german_vat_id(self) -> None:
        res1 = lv.validate_german_vat_id("DE123456789")
        self.assertTrue(res1["valid"])
        self.assertEqual(res1["countryCode"], "DE")
        self.assertEqual(res1["number"], "123456789")

        res2 = lv.validate_german_vat_id(" de 987 654 321 ")
        self.assertTrue(res2["valid"])
        self.assertEqual(res2["normalized"], "DE987654321")

    def test_rejects_invalid_german_vat_id(self) -> None:
        for vat in [None, "", "DE000000000", "DE012345678", "DE12345678", "DE1234567890", "AT123456789"]:
            self.assertFalse(lv.validate_german_vat_id(vat)["valid"], f"Expected invalid VAT: {vat!r}")

    def test_valid_sepa_ibans(self) -> None:
        samples = [
            ("DE89 3704 0044 0532 0130 00", "DE"),
            ("AT61 1904 3002 3457 3201", "AT"),
            ("CH93 0076 2011 6238 5295 7", "CH"),
            ("FR14 2004 1010 0505 0001 3M02 606", "FR"),
            ("nl91 abna 0417 1643 00", "NL"),
        ]
        for iban, country in samples:
            res = lv.validate_sepa_iban(iban)
            self.assertTrue(res["valid"], f"Expected valid IBAN: {iban}")
            self.assertEqual(res["countryCode"], country)

    def test_rejects_invalid_sepa_ibans(self) -> None:
        self.assertFalse(lv.validate_sepa_iban("DE88 3704 0044 0532 0130 00")["valid"])
        self.assertFalse(lv.validate_sepa_iban("DE89 3704 0044 0532 0130")["valid"])
        self.assertFalse(lv.validate_sepa_iban("US89 3704 0044 0532 0130 00")["valid"])
        self.assertFalse(lv.validate_sepa_iban("")["valid"])
        self.assertFalse(lv.validate_sepa_iban(None)["valid"])

    def test_cli_valid_json_exit_0(self) -> None:
        proc = subprocess.run(
            [sys.executable, str(REPO_ROOT / "python" / "leitweg_validator.py"), "04011000-1234512345-06", "--json"],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0)
        payload = json.loads(proc.stdout)
        self.assertTrue(payload["valid"])
        self.assertEqual(payload["level"], "municipality")

    def test_cli_invalid_json_exit_1(self) -> None:
        proc = subprocess.run(
            [sys.executable, str(REPO_ROOT / "python" / "leitweg_validator.py"), "04011000-1234512345-99", "--json"],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 1)
        payload = json.loads(proc.stdout)
        self.assertFalse(payload["valid"])
        self.assertEqual(payload["expectedCheckDigits"], "06")

    def test_cli_vat_iban_and_compute(self) -> None:
        vat_proc = subprocess.run(
            [sys.executable, str(REPO_ROOT / "python" / "leitweg_validator.py"), "DE123456789", "--type", "vat", "--json"],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(vat_proc.returncode, 0)
        self.assertTrue(json.loads(vat_proc.stdout)["valid"])

        iban_proc = subprocess.run(
            [
                sys.executable,
                str(REPO_ROOT / "python" / "leitweg_validator.py"),
                "DE89 3704 0044 0532 0130 00",
                "--type",
                "iban",
                "--json",
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(iban_proc.returncode, 0)
        self.assertEqual(json.loads(iban_proc.stdout)["countryCode"], "DE")

        comp_proc = subprocess.run(
            [sys.executable, str(REPO_ROOT / "python" / "leitweg_validator.py"), "--compute", "991-12345", "--json"],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(comp_proc.returncode, 0)
        self.assertEqual(json.loads(comp_proc.stdout)["leitwegId"], "991-12345-73")

    def test_privacy_red_team_scan(self) -> None:
        ignored_dirs = {".git", "node_modules", "__pycache__"}
        ignored_files = {"\u7ed3\u679c\u5361.md"}

        forbidden = [
            ("macOS home path", re.compile("/" + "Users/")),
            ("Windows home path", re.compile("C:\\\\" + "Users\\\\", re.IGNORECASE)),
            ("personal webmail", re.compile(r"@(gmail|qq|163|126|hotmail|outlook)\.com", re.IGNORECASE)),
            ("GitHub token", re.compile("(" + "ghp" + "_|" + "gho" + "_|" + "github_pat" + "_)[A-Za-z0-9_]+")),
            ("API secret prefix", re.compile("(" + "sk-" + "live|" + "sk-" + "proj|AKIA[0-9A-Z]{16}|" + "xoxb" + "-)")),
            ("CJK characters", re.compile(r"[\u4e00-\u9fff]")),
        ]

        scanned = 0
        for root, dirs, files in os.walk(REPO_ROOT):
            dirs[:] = [d for d in dirs if d not in ignored_dirs]
            for name in files:
                if name in ignored_files:
                    continue
                path = Path(root) / name
                content = path.read_text(encoding="utf-8")
                scanned += 1
                for label, pattern in forbidden:
                    self.assertIsNone(pattern.search(content), f"Privacy scan failed ({label}) in {path}")

        self.assertGreaterEqual(scanned, 6)

        git_name = subprocess.check_output(
            ["git", "config", "--local", "user.name"], cwd=REPO_ROOT, text=True
        ).strip()
        git_email = subprocess.check_output(
            ["git", "config", "--local", "user.email"], cwd=REPO_ROOT, text=True
        ).strip()
        self.assertEqual(git_name, "ClearSpec Software")
        self.assertEqual(git_email, "support@zugferdbatch.com")


if __name__ == "__main__":
    unittest.main()
