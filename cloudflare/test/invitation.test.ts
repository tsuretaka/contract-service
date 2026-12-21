import { describe, expect, it, vi } from 'vitest';
import { SmtpRecipientError, WorkerMailer } from '@workermailer/smtp';
import { deliver, invitation, isGuide } from '../src/invitation';
import type { ContractRow, Env, PartyRow } from '../src/types';

// Node has no cloudflare:sockets. Keep tests offline even if a developer
// has configured SMTP locally.
vi.mock('@workermailer/smtp', () => ({
  WorkerMailer: { connect: vi.fn() },
  SmtpRecipientError: class extends Error {},
  isValidEmail: (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s),
  LogLevel: { NONE: 0 }
}));

const env = { APP_ORIGIN: 'https://contract.test', SMTP_CC: 'copy@example.com', SMTP_PASSWORD: 'test-only' } as Env;
const signer = { role: 'signer', name: '山田 太郎', email: 'client@example.com' } as PartyRow;
const contract = { title: '業務委託契約書', parties: [{ role: 'company', name: 'テスト株式会社' }, signer] } as ContractRow & { parties: PartyRow[] };
const preview = (overrides: Partial<Env> = {}) =>
  invitation({ ...env, ...overrides }, contract, signer, 'test', '2026-12-21T16:00:00Z');

describe('signature invitation', () => {
  it('previews the registered recipient, mandatory CC, signing steps and expiry in Japan', async () => {
    const { mail, signingUrl, configured, confirmation } = await preview();
    expect(configured).toBe(true);
    expect(mail).toMatchObject({
      to: signer.email, cc: env.SMTP_CC, subject: '【ご署名のお願い】業務委託契約書',
      from: { name: 'COLT電子契約サービス', email: 'contract-service@colt.co.jp' }
    });
    expect(signingUrl).toBe('https://contract.test/sign/?token=test');
    for (const word of ['テスト株式会社', signingUrl, '2026年12月22日 1:00', '「山田 太郎」', '同意します', '署名して完了する']) {
      expect(mail.text).toContain(word);
    }
    expect((await preview({ SMTP_CC: 'changed@example.com' })).confirmation).not.toBe(confirmation);
    expect(JSON.stringify(await preview())).not.toContain(env.SMTP_PASSWORD);
  });

  it('disables delivery when the password or the CC is missing', async () => {
    expect((await preview({ SMTP_PASSWORD: undefined })).configured).toBe(false);
    expect((await preview({ SMTP_CC: undefined })).configured).toBe(false);
    expect((await preview({ SMTP_CC: '  ' })).configured).toBe(false);
  });

  it('rejects line breaks in titles and invalid guide uploads', async () => {
    const result = await invitation(env, { ...contract, title: '件名\r\nBcc: other@example.com' },
      signer, 'test', '2026-12-21T16:00:00Z');
    expect(result.valid).toBe(false);
    for (const bad of [null, 'iVBORw0KGgoAAAANSUhEUg==', btoa('%PDF-document'), 'a'.repeat(1_400_004)]) {
      expect(isGuide(bad)).toBe(false);
    }
  });

  it('sends one PNG with the preview and distinguishes rejection from an uncertain result', async () => {
    const { mail } = await preview();
    const send = vi.fn().mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new SmtpRecipientError('rejected', mail.cc))
      .mockRejectedValueOnce(new Error('connection lost'));
    const close = vi.fn().mockResolvedValue(undefined);
    vi.mocked(WorkerMailer.connect).mockResolvedValue({ send, close } as unknown as WorkerMailer);
    expect(await deliver('test-only', mail, 'png')).toBe('accepted');
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      ...mail, attachments: [{ filename: 'signing-guide.png', mimeType: 'image/png', content: 'png' }]
    }));
    expect(await deliver('test-only', mail, 'png')).toBe('failed');
    expect(await deliver('test-only', mail, 'png')).toBe('unknown');
    expect(send).toHaveBeenCalledTimes(3);
    expect(close).toHaveBeenCalledTimes(3);
  });
});
