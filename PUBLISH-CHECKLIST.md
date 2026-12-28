# Publish Checklist (`leitweg-id-validator`)

Complete every step below **before** creating a public GitHub repository or pushing commits.

## 1. Verify GitHub CLI Account Identity (Anti-Doxxing Gate)

```bash
gh auth status
```

- Confirm the active GitHub account is the intended **brand / pseudonymous account** (for example, `ClearSpec Software` or a dedicated organization/brand handle).
- **STOP** if `gh auth status` shows a personal legal name, personal email, or employer-linked account. Switch accounts (`gh auth switch` or `gh auth login`) before running any remote command.

## 2. Verify Local Git Author & Clean Commit History

```bash
git config --local user.name
git config --local user.email
git log --format="%h %an <%ae> %s" -n 5
```

Expected values:
- `user.name`: `ClearSpec Software`
- `user.email`: `support@zugferdbatch.com`

## 3. Run Full Dual-Language Test Suite & Privacy Red-Team Scan

```bash
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
```

Confirm all tests pass with zero warnings and zero leaked local paths, personal emails, or secrets.

## 4. Create Public Repository & Push (Manual Approval Required)

```bash
gh repo create leitweg-id-validator \
  --public \
  --source=. \
  --remote=origin \
  --description "Zero-dependency German e-invoicing validator: Leitweg-ID (XRechnung 3.0.2 Mod-97-10), USt-IdNr & SEPA IBAN in JS (ESM) and Python 3." \
  --push
```

## 5. Apply Recommended GitHub Topics (10 Topics)

Recommended topics:
`zugferd`, `xrechnung`, `e-rechnung`, `en16931`, `factur-x`, `leitweg-id`, `einvoice`, `pdfa3`, `germany`, `b2b-invoicing`

```bash
gh repo edit \
  --add-topic zugferd \
  --add-topic xrechnung \
  --add-topic e-rechnung \
  --add-topic en16931 \
  --add-topic factur-x \
  --add-topic leitweg-id \
  --add-topic einvoice \
  --add-topic pdfa3 \
  --add-topic germany \
  --add-topic b2b-invoicing
```

## 6. Post-Publish Verification

- Verify `README.md` renders cleanly on GitHub (tables, code blocks, links to `https://zugferdbatch.com` and `https://zugferdbatch.com/?lang=de`).
- Verify `LICENSE` is detected by GitHub as `MIT License`.
- Verify repository Topics show all 10 tags.
