import { isValidEmail, LogLevel, SmtpRecipientError, WorkerMailer } from '@workermailer/smtp';
import { sha256 } from './crypto';
import type { ContractRow, Env, PartyRow } from './types';

const from = { name: 'COLT電子契約サービス', email: 'contract-service@colt.co.jp' };
const date = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo', dateStyle: 'long', timeStyle: 'short', hourCycle: 'h23'
});

export async function invitation(env: Env, contract: ContractRow & { parties: PartyRow[] }, signer: PartyRow, token: string, expiresAt: string) {
  const signingUrl = `${env.APP_ORIGIN.replace(/\/$/, '')}/sign/?token=${encodeURIComponent(token)}`;
  const issuer = contract.parties.find(p => p.role === 'company')?.name;
  const to = signer.email ?? '';
  const subject = `【ご署名のお願い】${contract.title}`;
  const text = `${signer.name} 様

${issuer ? issuer + 'より、' : ''}「${contract.title}」へのご署名のお願いです。
下記の専用URLから契約書をご確認ください。

■ 署名用URL
${signingUrl}

有効期限　${date.format(new Date(expiresAt))}（日本時間）

■ ご署名の手順
1. 契約書の下にある「署名の実行」で、お名前を「${signer.name}」と入力してください。
2. 内容に同意いただける場合は「契約書の内容を確認し、同意します」にチェックを入れてください。
3. 「署名して完了する」を押してください。

添付の画像でも手順をご確認いただけます。
署名が完了すると、署名済みの契約書と締結証明書をダウンロードできます。

このURLはご本人専用です。ほかの方への転送はお控えください。
お心当たりがない場合は、URLを開かずにこのメールにご返信ください。

${from.name}
${from.email}`;
  const cc = env.SMTP_CC?.trim() ?? '';
  const mail = { from, to, cc, subject, text };
  const valid = isValidEmail(to) && !/[\x00-\x1f\x7f\u2028\u2029]/u.test(contract.title + signer.name + (issuer ?? ''));
  const confirmation = await sha256(JSON.stringify(mail));
  return { signingUrl, expiresAt, recipient: to, mail, confirmation, valid, configured: Boolean(env.SMTP_PASSWORD) && isValidEmail(cc) };
}

// Reject non-PNG uploads, oversized inputs and malformed base64 before contacting SMTP.
export function isGuide(content: unknown): content is string {
  if (typeof content !== 'string' || content.length > 1_400_000 || content.length % 4 ||
      !content.startsWith('iVBORw0KGgoAAAANSUhEUg') || !/^[A-Za-z0-9+/]+={0,2}$/.test(content)) return false;
  const bytes = atob(content);
  const n = (i: number) => bytes.charCodeAt(i) * 256 + bytes.charCodeAt(i + 1);
  return n(16) === 0 && n(18) === 1320 && n(20) === 0 && n(22) >= 1316 && n(22) <= 8192 &&
    bytes.endsWith('\x00\x00\x00\x00IEND\xaeB\x60\x82');
}

// Fold long Japanese subjects into encoded words, keeping UTF-8 characters intact.
function header(value: string) {
  return (value.match(/.{1,14}/gu) ?? []).map(chunk =>
    `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(chunk)))}?=`
  ).join('\r\n ');
}

export async function sendCompletion(env: Env, contract: Pick<ContractRow, 'id' | 'title'>, signedAt: string) {
  // The one internal copy recipient is the sole recipient of completion notices.
  const to = env.SMTP_CC?.trim() ?? '';
  if (!env.SMTP_PASSWORD || !isValidEmail(to) || /[,;\r\n]/.test(to)) return 'failed';
  const title = contract.title.replace(/[\x00-\x1f\x7f\u2028\u2029]+/gu, ' ');
  const text = `契約書への署名が完了しました。

契約ID　${contract.id}
署名日時　${date.format(new Date(signedAt))}（日本時間）

管理画面の契約一覧から、署名済みの契約書と締結証明書を確認できます。
${env.APP_ORIGIN.replace(/\/$/, '')}/

${from.name}`;
  return deliver(env.SMTP_PASSWORD, { from, to, subject: `【署名完了】${title}`, text });
}

type Mail = { from: typeof from; to: string; cc?: string; subject: string; text: string };

export async function deliver(password: string, mail: Mail, guide?: string) {
  let client: WorkerMailer;
  try {
    client = await WorkerMailer.connect({
      host: 'smtp.muumuu-mail.com', port: 465, secure: true, startTls: false,
      credentials: { username: from.email, password }, authType: ['plain', 'login'],
      logLevel: LogLevel.NONE, socketTimeoutMs: 10000, responseTimeoutMs: 15000
    });
  } catch {
    return 'failed';
  }
  try {
    await client.send({
      ...mail,
      headers: { Subject: header(mail.subject), From: `${header(from.name)} <${from.email}>` },
      attachments: guide ? [{ filename: 'signing-guide.png', mimeType: 'image/png', content: guide }] : undefined
    });
    return 'accepted';
  } catch (cause) {
    // A disconnect after DATA may have happened after acceptance. Do not retry.
    return cause instanceof SmtpRecipientError ? 'failed' : 'unknown';
  } finally {
    await client.close().catch(() => {});
  }
}
