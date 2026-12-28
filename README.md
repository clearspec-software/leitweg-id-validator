# leitweg-id-validator

**Zero-dependency German e-invoicing validator for Leitweg-ID (`XRechnung 3.0.2` / `BT-10`, `ISO/IEC 7064 Mod-97-10`), German `USt-IdNr` (VAT ID), and SEPA `IBAN` (`ISO 13616`).**

*Abhängigkeitsfreier Prüfer für deutsche E-Rechnungen (Leitweg-ID nach ISO/IEC 7064 Mod-97-10, USt-IdNr und SEPA-IBAN) in JavaScript (ESM) und Python 3.*

---

## 10-Second Quickstart / Schnellstart

### Node.js CLI (ESM, 0 npm dependencies)

```bash
# Validate a Leitweg-ID (exit code 0 = valid, 1 = invalid)
node bin/leitweg-check.mjs 04011000-1234512345-06

# Machine-readable JSON output for CI/CD or ERP pipelines
node bin/leitweg-check.mjs 04011000-1234512345-06 --json

# Compute ISO/IEC 7064 Mod-97-10 check digits
node bin/leitweg-check.mjs --compute 04011000-1234512345

# Validate German USt-IdNr or SEPA IBAN
node bin/leitweg-check.mjs "DE 123 456 789" --type vat --json
node bin/leitweg-check.mjs "DE89 3704 0044 0532 0130 00" --type iban --json
```

### JavaScript (ESM) API

```js
import {
  computeLeitwegCheckDigits,
  formatLeitwegId,
  validateGermanVatId,
  validateLeitwegId,
  validateSepaIban,
} from "./js/leitweg.mjs";

validateLeitwegId("04011000-1234512345-06");
// => { valid: true, normalized: "04011000-1234512345-06", grob: "04011000", fein: "1234512345", checkDigits: "06", expectedCheckDigits: "06", level: "municipality", error: null }

computeLeitwegCheckDigits("04011000-1234512345"); // => "06"
formatLeitwegId("991", "12345");                   // => "991-12345-73"
validateGermanVatId("DE123456789");                // => { valid: true, ... }
validateSepaIban("DE89 3704 0044 0532 0130 00");   // => { valid: true, ... }
```

### Python 3 (Standard Library Only, 0 pip dependencies)

```bash
python3 python/leitweg_validator.py 04011000-1234512345-06 --json
python3 python/leitweg_validator.py --compute 991-12345
python3 python/leitweg_validator.py "DE89 3704 0044 0532 0130 00" --type iban --json
```

```python
from python.leitweg_validator import (
    compute_leitweg_check_digits,
    format_leitweg_id,
    validate_german_vat_id,
    validate_leitweg_id,
    validate_sepa_iban,
)

result = validate_leitweg_id("04011000-1234512345-06")
assert result["valid"] is True
```

---

## German E-Invoicing Mandate Timeline (`§ 14` & `§ 27 Abs. 38 UStG`)

Under the German Growth Opportunities Act (*Wachstumschancengesetz*), domestic B2B e-invoicing following **EN 16931** (ZUGFeRD 2.x / Factur-X and XRechnung) rolls out in three statutory phases:

| Effective Date | Statutory Scope (`§ 14` & `§ 27 Abs. 38 UStG`) | Practical Impact |
| --- | --- | --- |
| **2025-01-01** | **Mandatory Receipt** (*Empfangspflicht*) | Every German B2B business must be able to receive and archive EN 16931 e-invoices (ZUGFeRD / XRechnung). |
| **2027-01-01** | **Mandatory Issuance (`> €800,000`)** | Businesses with prior-year domestic turnover above **€800,000** must issue structured e-invoices for domestic B2B supplies. |
| **2028-01-01** | **Universal B2B Issuance** | All German B2B businesses must issue structured e-invoices regardless of turnover. Small-value invoices (**`≤ €250`**, *Kleinbetragsrechnungen* per `§ 33 UStDV`) remain exempt. |

Public-sector B2G invoices in Germany already require XRechnung with a valid buyer routing identifier (**Leitweg-ID** in field `BT-10`).

---

## Tool Selection: Single-Field CLI vs. Local Batch Conversion

Use this repository when you need a lightweight, zero-dependency check inside scripts, forms, or CI pipelines. When you need to generate compliant **ZUGFeRD 2.3 (`ISO 19005-3 PDF/A-3b`)** or **XRechnung 3.0.2 XML** files in bulk without uploading financial documents to external servers, compare the two workflows below:

| Capability | `leitweg-id-validator` (This Repo) | [ZUGFeRD Batch](https://zugferdbatch.com) ([Deutsch](https://zugferdbatch.com/?lang=de)) |
| --- | --- | --- |
| **Primary Use Case** | Validate/compute single `Leitweg-ID`, `USt-IdNr`, and SEPA `IBAN` in code or CLI | Batch-convert **1–200 PDF/CSV** invoices into compliant **ZUGFeRD 2.3 (`ISO 19005-3 PDF/A-3b`)** & **XRechnung 3.0.2 XML** |
| **Runtime & Privacy** | Local Node.js / Python process (`0` network calls) | **100% browser-local** (`0 Bytes Uploaded` / `DSGVO Art. 25` Privacy by Design) |
| **Setup Required** | Node.js ≥ 18 or Python ≥ 3.10 | None (runs directly in the browser, no installation) |
| **Pricing** | Free & open source (MIT) | First invoice **`$0`** watermark-free verification; **`$19`** one-time batch pass (no subscription) |
| **Best For** | Developers, ERP integrations, CI validation checks | Accountants, SMEs, freelancers, and finance teams preparing for the 2027/2028 mandate |

---

## Validation Rules Summary

1. **Leitweg-ID (`XRechnung 3.0.2`, `BT-10`)**:
   - Format: `<Grob: 2..12 digits>[-<Fein: 1..30 A-Z0-9>]-<Check: 2 digits>`.
   - Checksum: Concatenate `Grob` + `Fein` (without hyphens), expand letters `A–Z` to `10–35`, append `00`, and compute `98 - (num mod 97)` zero-padded to 2 digits (`ISO/IEC 7064 Mod-97-10`).
   - Verification checks both `mod97(bodyDigits + checkDigits) === 1` and exact match against the canonical `02..98` check digits.
2. **German VAT ID (`USt-IdNr`)**:
   - Normalized by stripping whitespace and uppercasing; strictly matches `^DE[1-9]\d{8}$` (rejects all-zero and leading-zero numbers).
3. **SEPA IBAN (`ISO 13616`)**:
   - Strips whitespace, uppercases, verifies country-specific SEPA length (`DE=22`, `AT=20`, `CH=21`, `FR=27`, `NL=18`, etc.), rotates the first 4 characters to the end, converts `A–Z` to `10–35`, and verifies `mod 97 === 1`.

---

## FAQ

### 1. Why does my Leitweg-ID fail `ISO/IEC 7064 Mod-97-10` validation?
Common causes include:
- A typo in the last two check digits (or a trailing space/hidden character copied from a PDF).
- Hyphens kept inside the numeric string during a custom checksum calculation—hyphens must be stripped before converting `A–Z` to `10–35`.
- Using lowercase letters without uppercasing prior to conversion.
Run `node bin/leitweg-check.mjs <id> --json` to inspect `checkDigits` vs. `expectedCheckDigits`.

### 2. What is the difference between ZUGFeRD 2.3 (`PDF/A-3b`) and XRechnung 3.0.2 XML?
- **XRechnung 3.0.2** is a pure XML format (UBL or CII) primarily used for German public-sector (B2G) invoicing where a **Leitweg-ID** (`BT-10`) is mandatory.
- **ZUGFeRD 2.3** (aligned with **Factur-X**) is a hybrid **ISO 19005-3 PDF/A-3b** file that embeds the EN 16931 XML inside a human-readable PDF—widely preferred in B2B workflows because both humans and accounting software can read the same file. Tools like [ZUGFeRD Batch](https://zugferdbatch.com) generate both formats locally in the browser.

### 3. Does validating or converting e-invoices require uploading sensitive data to third-party servers?
No. Both this CLI/library and browser-local converters such as [ZUGFeRD Batch](https://zugferdbatch.com/?lang=de) process invoice identifiers and files entirely on your own device (`0 Bytes Uploaded`), supporting **DSGVO Art. 25** (*Datenschutz durch Technikgestaltung*) requirements for tax and accounting data.

---

## Running Tests

```bash
# JavaScript (ESM) unit tests
node --test tests/*.test.mjs

# Python 3 unit tests
python3 -m unittest discover -s tests -v
```

## License

MIT © 2026 ClearSpec Software. See [LICENSE](./LICENSE).
