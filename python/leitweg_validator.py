#!/usr/bin/env python3
"""Zero-dependency German e-invoicing validator (Python 3 standard library).

Supports:
- Leitweg-ID (XRechnung 3.0.2 BT-10, ISO/IEC 7064 Mod-97-10)
- German USt-IdNr (VAT ID)
- SEPA IBAN (ISO 13616 Mod-97)

Copyright (c) 2026 ClearSpec Software (MIT License)
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from typing import Any

LEITWEG_BODY_RE = re.compile(r"^(\d{2,12})(?:-([A-Z0-9]{1,30}))?$")
LEITWEG_FULL_RE = re.compile(r"^(\d{2,12})(?:-([A-Z0-9]{1,30}))?-(\d{2})$")
GERMAN_VAT_RE = re.compile(r"^DE([1-9]\d{8})$")
IBAN_BASIC_RE = re.compile(r"^([A-Z]{2})(\d{2})([A-Z0-9]+)$")

SEPA_IBAN_LENGTHS: dict[str, int] = {
    "AD": 24,
    "AT": 20,
    "BE": 16,
    "BG": 22,
    "CH": 21,
    "CY": 28,
    "CZ": 24,
    "DE": 22,
    "DK": 18,
    "EE": 20,
    "ES": 24,
    "FI": 18,
    "FR": 27,
    "GB": 22,
    "GR": 27,
    "HR": 21,
    "HU": 28,
    "IE": 22,
    "IS": 26,
    "IT": 27,
    "LI": 21,
    "LT": 20,
    "LU": 20,
    "LV": 21,
    "MC": 27,
    "MT": 31,
    "NL": 18,
    "NO": 15,
    "PL": 28,
    "PT": 25,
    "RO": 24,
    "SE": 24,
    "SI": 19,
    "SK": 24,
    "SM": 27,
    "VA": 22,
}


def mod97(digit_string: str) -> int:
    """Compute digit_string mod 97 digit by digit."""
    remainder = 0
    for ch in digit_string:
        code = ord(ch) - 48
        if code < 0 or code > 9:
            raise ValueError(f'Invalid digit in mod97 input: "{ch}"')
        remainder = (remainder * 10 + code) % 97
    return remainder


def alphanumeric_to_digits(value: str) -> str:
    """Expand uppercase A-Z to 10..35 per ISO/IEC 7064 / ISO 13616."""
    parts: list[str] = []
    for ch in value:
        code = ord(ch)
        if 48 <= code <= 57:
            parts.append(ch)
        elif 65 <= code <= 90:
            parts.append(str(code - 55))
        else:
            raise ValueError(f'Unsupported character for ISO 7064 conversion: "{ch}"')
    return "".join(parts)


def _classify_leitweg_level(grob: str) -> str:
    if grob.startswith("99"):
        return "federal"
    if len(grob) == 2:
        return "state"
    if len(grob) <= 5:
        return "district"
    return "municipality"


def compute_leitweg_check_digits(body: str) -> str:
    """Compute 2-digit ISO/IEC 7064 Mod-97-10 check digits for a Leitweg-ID body."""
    if not isinstance(body, str):
        raise TypeError("Leitweg-ID body must be a string.")
    normalized = body.strip().upper()
    match = LEITWEG_BODY_RE.match(normalized)
    if not match:
        raise ValueError(
            "Invalid Leitweg-ID body. Expected <Grob: 2..12 digits> or <Grob>-<Fein: 1..30 A-Z0-9>."
        )
    grob, fein = match.group(1), match.group(2) or ""
    numeric = f"{alphanumeric_to_digits(grob + fein)}00"
    check = 98 - mod97(numeric)
    return f"{check:02d}"


def format_leitweg_id(grob: str, fein: str | None = None) -> str:
    """Build a complete, checksum-valid Leitweg-ID from Grob and optional Fein."""
    if not isinstance(grob, str):
        raise TypeError("Leitweg-ID Grob must be a string.")
    grob_norm = grob.strip()
    fein_norm = "" if fein is None else str(fein).strip().upper()
    body = f"{grob_norm}-{fein_norm}" if fein_norm else grob_norm
    check_digits = compute_leitweg_check_digits(body)
    return f"{body}-{check_digits}"


def validate_leitweg_id(value: Any) -> dict[str, Any]:
    """Validate a German XRechnung Leitweg-ID (BT-10) using ISO/IEC 7064 Mod-97-10."""
    if not isinstance(value, str):
        return {
            "valid": False,
            "normalized": None,
            "grob": None,
            "fein": None,
            "checkDigits": None,
            "expectedCheckDigits": None,
            "level": None,
            "error": "Leitweg-ID must be a string.",
        }

    normalized = value.strip().upper()
    if not normalized:
        return {
            "valid": False,
            "normalized": "",
            "grob": None,
            "fein": None,
            "checkDigits": None,
            "expectedCheckDigits": None,
            "level": None,
            "error": "Leitweg-ID must not be empty.",
        }

    match = LEITWEG_FULL_RE.match(normalized)
    if not match:
        return {
            "valid": False,
            "normalized": normalized,
            "grob": None,
            "fein": None,
            "checkDigits": None,
            "expectedCheckDigits": None,
            "level": None,
            "error": (
                "Invalid Leitweg-ID format. Expected "
                "<Grob: 2..12 digits>[-<Fein: 1..30 A-Z0-9>]-<2 check digits>."
            ),
        }

    grob, fein, check_digits = match.group(1), match.group(2), match.group(3)
    body = f"{grob}-{fein}" if fein else grob
    expected_check_digits = compute_leitweg_check_digits(body)
    full_numeric = f"{alphanumeric_to_digits(grob + (fein or ''))}{check_digits}"
    is_valid = mod97(full_numeric) == 1 and check_digits == expected_check_digits
    level = _classify_leitweg_level(grob)

    if not is_valid:
        return {
            "valid": False,
            "normalized": normalized,
            "grob": grob,
            "fein": fein,
            "checkDigits": check_digits,
            "expectedCheckDigits": expected_check_digits,
            "level": level,
            "error": (
                f"Invalid ISO/IEC 7064 Mod-97-10 check digits "
                f"(got {check_digits}, expected {expected_check_digits})."
            ),
        }

    return {
        "valid": True,
        "normalized": normalized,
        "grob": grob,
        "fein": fein,
        "checkDigits": check_digits,
        "expectedCheckDigits": expected_check_digits,
        "level": level,
        "error": None,
    }


def validate_german_vat_id(vat: Any) -> dict[str, Any]:
    """Validate a German VAT ID (USt-IdNr): DE followed by 9 digits (first digit 1-9)."""
    if not isinstance(vat, str):
        return {
            "valid": False,
            "normalized": None,
            "countryCode": None,
            "number": None,
            "error": "German VAT ID must be a string.",
        }

    normalized = re.sub(r"\s+", "", vat).upper()
    if not normalized:
        return {
            "valid": False,
            "normalized": "",
            "countryCode": None,
            "number": None,
            "error": "German VAT ID must not be empty.",
        }

    match = GERMAN_VAT_RE.match(normalized)
    if not match:
        return {
            "valid": False,
            "normalized": normalized,
            "countryCode": "DE" if normalized.startswith("DE") else None,
            "number": None,
            "error": "Invalid German USt-IdNr format. Expected DE followed by 9 digits (first digit 1-9).",
        }

    return {
        "valid": True,
        "normalized": normalized,
        "countryCode": "DE",
        "number": match.group(1),
        "error": None,
    }


def validate_sepa_iban(iban: Any) -> dict[str, Any]:
    """Validate a SEPA IBAN using ISO 13616 country lengths and Mod-97 check."""
    if not isinstance(iban, str):
        return {
            "valid": False,
            "normalized": None,
            "formatted": None,
            "countryCode": None,
            "checkDigits": None,
            "bban": None,
            "error": "IBAN must be a string.",
        }

    normalized = re.sub(r"\s+", "", iban).upper()
    if not normalized:
        return {
            "valid": False,
            "normalized": "",
            "formatted": None,
            "countryCode": None,
            "checkDigits": None,
            "bban": None,
            "error": "IBAN must not be empty.",
        }

    match = IBAN_BASIC_RE.match(normalized)
    if not match:
        return {
            "valid": False,
            "normalized": normalized,
            "formatted": None,
            "countryCode": None,
            "checkDigits": None,
            "bban": None,
            "error": "Invalid IBAN syntax. Expected 2-letter country code, 2 check digits, and alphanumeric BBAN.",
        }

    country_code, check_digits, bban = match.group(1), match.group(2), match.group(3)
    expected_length = SEPA_IBAN_LENGTHS.get(country_code)
    if expected_length is None:
        return {
            "valid": False,
            "normalized": normalized,
            "formatted": None,
            "countryCode": country_code,
            "checkDigits": check_digits,
            "bban": bban,
            "error": f"Unsupported or non-SEPA IBAN country code: {country_code}.",
        }

    if len(normalized) != expected_length:
        return {
            "valid": False,
            "normalized": normalized,
            "formatted": None,
            "countryCode": country_code,
            "checkDigits": check_digits,
            "bban": bban,
            "error": f"Invalid IBAN length for {country_code} (got {len(normalized)}, expected {expected_length}).",
        }

    rearranged = f"{bban}{country_code}{check_digits}"
    is_valid = mod97(alphanumeric_to_digits(rearranged)) == 1
    formatted = " ".join(normalized[i : i + 4] for i in range(0, len(normalized), 4))

    if not is_valid:
        return {
            "valid": False,
            "normalized": normalized,
            "formatted": formatted,
            "countryCode": country_code,
            "checkDigits": check_digits,
            "bban": bban,
            "error": "Invalid ISO 13616 Mod-97 IBAN checksum.",
        }

    return {
        "valid": True,
        "normalized": normalized,
        "formatted": formatted,
        "countryCode": country_code,
        "checkDigits": check_digits,
        "bban": bban,
        "error": None,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="leitweg_validator.py",
        description="Zero-dependency German e-invoicing validator (Leitweg-ID, German USt-IdNr, SEPA IBAN).",
    )
    parser.add_argument("value", nargs="+", help="Identifier to validate or Leitweg-ID body when using --compute")
    parser.add_argument(
        "--type",
        choices=("leitweg", "vat", "iban"),
        default="leitweg",
        help="Validation mode (default: leitweg)",
    )
    parser.add_argument(
        "--compute",
        action="store_true",
        help="Compute ISO/IEC 7064 Mod-97-10 check digits for a Leitweg-ID body",
    )
    parser.add_argument("--json", action="store_true", help="Output machine-readable JSON")
    args = parser.parse_args(argv)

    raw_input = " ".join(args.value)

    if args.compute:
        try:
            normalized_body = raw_input.strip().upper()
            check_digits = compute_leitweg_check_digits(normalized_body)
            leitweg_id = f"{normalized_body}-{check_digits}"
            payload = {
                "valid": True,
                "body": normalized_body,
                "checkDigits": check_digits,
                "leitwegId": leitweg_id,
            }
            if args.json:
                print(json.dumps(payload, indent=2))
            else:
                print(f"OK  {leitweg_id} (check digits: {check_digits})")
            return 0
        except (TypeError, ValueError) as exc:
            if args.json:
                print(json.dumps({"valid": False, "error": str(exc)}, indent=2))
            else:
                print(f"INVALID  {exc}", file=sys.stderr)
            return 1

    if args.type == "leitweg":
        result = validate_leitweg_id(raw_input)
    elif args.type == "vat":
        result = validate_german_vat_id(raw_input)
    else:
        result = validate_sepa_iban(raw_input)

    if args.json:
        print(json.dumps(result, indent=2))
    elif result["valid"]:
        label = result["formatted"] if args.type == "iban" else result["normalized"]
        extra = f" (level: {result['level']})" if args.type == "leitweg" else ""
        print(f"VALID  {label}{extra}")
    else:
        print(f"INVALID  {result['error']}", file=sys.stderr)

    return 0 if result["valid"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
