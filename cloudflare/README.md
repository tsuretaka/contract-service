# Cloudflare replacement PoC

This directory is an isolated replacement for the Streamlit + Supabase application. The existing Python application and production data are not modified.

## Preserved behavior

- Administrator login and private dashboard
- Contract creation with PDF upload and SHA-256 integrity record
- Company and signer parties (`cs_parties`)
- One-time, expiring signing URL; only the SHA-256 token hash is stored
- NFKC signer-name verification and explicit consent
- Original PDF integrity verification before signing
- Footer stamp on every page, appended completion certificate, and private downloads
- Global `previous_hash -> record_hash` audit chain protected from concurrent forks by a unique predecessor constraint
- Draft, sent, signed, and void lifecycle

The runtime does not connect to production Supabase. A one-time migration path is provided below.

## Signature invitations

Issuing or reissuing a signing URL sets the contract to `sent`. This means the signature is pending. It does not trigger email. The administrator can copy the URL or review the message and confirm delivery before closing the dialog. Reissuing a URL invalidates the previous one.

- Apply D1 migration `0003_invitation.sql` before deploying the new Worker. Set `APP_ORIGIN` to the admin Pages origin.
- Configure `SMTP_PASSWORD` (sender mailbox password) and `SMTP_CC` (one required copy recipient) as encrypted Worker secrets during the approved rollout. Keep real values out of Git. The sender uses Muumuu Mail over TLS on port 465. Without either setting, manual sharing remains available and the send button is disabled.
- The signing party and the CC recipient receive the same private signing URL and a personalized PNG guide. The contract PDF stays in private storage. Confirm both recipients before sending.
- The list shows the result for the current URL. `accepted` means the SMTP server accepted the message. Delivery to the inbox is unverified. `failed` permits manual retry. For `unknown`, check the mailbox and audit trail before considering another invitation. Empty history includes manual sharing and earlier records.
- After a new signature is saved and audited, the Worker sends one separate notification to the internal `SMTP_CC` address only, even for a manually shared link. Keep this setting restricted to the approved internal mailbox. The notice includes the contract title, ID, signing time and admin page, without attachments or a signing link. The admin list reads the outcome from `completion_mail_*` audit events. There are no retries or backfills. Mail failures do not affect the signature or PDF downloads.
- Tests mock SMTP. Do not send actual email or use production credentials, signing links or contract data during local tests.

## Local verification

1. Add the two settings from `.dev.vars.example` to a local `.dev.vars` using test values.
2. Run `npm ci`, `npm run db:migrate:local`, then `npm run dev`.
3. Run `npm run typecheck` and `npm test`. For local browser tests, serve the static frontend with `/api/` routed only to the local Worker and set `APP_ORIGIN` to that frontend origin. The deployed Pages Function targets the production Worker even under Pages dev.
4. Create a test contract, issue its URL, and complete the signature in the isolated environment.

Local Wrangler uses local D1 and R2 state under `.wrangler/`; it does not touch production services.

## Cloudflare setup

1. Create D1 database `contract-service-poc` and R2 bucket `contract-service-poc`.
2. Put the returned D1 ID in `wrangler.jsonc`.
3. Set `APP_ORIGIN` to the Pages production URL. Remove the local default admin username if a different name is desired.
4. Upload the official IPAex Gothic TrueType font to the private R2 key configured by `PDF_FONT_KEY` (currently `system/fonts/ipaexg.ttf`). The Worker subsets and embeds it so Japanese contract and signer names remain readable in the certificate. Keep the IPA Font License Agreement with the deployment records.
5. Add encrypted Worker secrets with `wrangler secret put ADMIN_PASSWORD` and `wrangler secret put SESSION_SECRET` (32+ random bytes).
6. Apply migrations, deploy the Worker, and deploy `frontend` plus its Pages Function as a Pages project.
7. Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as GitHub Actions secrets. The workflow verifies every change and deploys pushes to this PoC branch.

Do not add production Supabase credentials or real contract data. The committed historical `DEPLOYMENT.md` contains legacy operational values and must not be reused for the PoC; rotate any value that is still active before production use.

## Secrets and boundaries

- D1 and R2 are accessed through bindings, not access keys.
- PDF objects have no public R2 URL; authenticated API routes or the live signing token proxy them.
- Admin sessions are HMAC-signed, `HttpOnly`, `Secure`, `SameSite=Strict`, and expire after 12 hours.
- Raw signing tokens are returned once and never persisted.
- This is a functional PoC, not a legal determination about electronic-signature enforceability.

## Legacy data migration

`scripts/migrate_legacy.py` validates an operator-created JSON export before it writes anything. Its default mode downloads every listed public source object, checks the recorded size, and verifies original PDF hashes whose filenames are SHA-256 values. Pass `--apply` only after the dry-run report is clean and a D1 backup exists.

The import is idempotent. Legacy contracts are tagged with `source_system=legacy_supabase`, files are stored below `legacy/contracts/`, and original audit hashes are preserved in `cs_legacy_audit_events`. Unused legacy signing sessions are revoked on import because their previously issued URLs point to the old application; the admin UI can issue replacement links for sent contracts.

Do not commit the export, downloaded contracts, generated SQL, or migration reports. Keep the old service available until row counts, object counts, file hashes, and representative PDF downloads have all been checked on Cloudflare.

For the verified migration result, known source anomalies, and the production handover sequence, see [CUTOVER.md](CUTOVER.md).
