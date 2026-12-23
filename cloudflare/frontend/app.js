import { downloadSigningGuide, signingGuide } from './signing-guide.js?v=20261221-3';

const $=s=>document.querySelector(s);const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path,options={}){const r=await fetch(path,{credentials:'include',...options});const type=r.headers.get('content-type')||'';const body=type.includes('json')?await r.json():await r.text();if(!r.ok)throw new Error(body.error||body);return body}
function message(el,text,bad=false){el.innerHTML=text?`<div class="notice ${bad?'error':''}">${esc(text)}</div>`:''}
async function boot(){try{await api('/api/auth/me');$('#login').classList.add('hidden');$('#app').classList.remove('hidden');$('#logout').classList.remove('hidden');await contracts()}catch{}}
$('#loginForm').onsubmit=async e=>{e.preventDefault();try{await api('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});location.reload()}catch(x){message($('#loginMessage'),x.message,true)}};
$('#logout').onclick=async()=>{await api('/api/auth/logout',{method:'POST'});location.reload()};

const steps = document.querySelectorAll('#steps li');
const tabs = document.querySelectorAll('[data-view]');
function showStep(current) {
  steps.forEach((step, i) => {
    const done = current > i + 1;
    step.classList.toggle('done', done);
    step.querySelector('span').textContent = done ? '✓' : i + 1;
    if (current === i + 1) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  });
}

// 一覧に異なる状態の契約が並ぶため、操作中の1件だけ手順を示す。
let activeId;
function showView(view) {
  activeId = null;
  for (const button of tabs) {
    const selected = button.dataset.view === view;
    if (selected) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
    $('#' + button.dataset.view).classList.toggle('hidden', !selected);
  }
  $('#steps').hidden = view === 'audit';
  showStep(view === 'create' ? 1 : 0);
  message($('#contractMessage'), '');
}

tabs.forEach(button => button.onclick = async () => {
  const view = button.dataset.view;
  showView(view);
  if (view === 'contracts') await contracts();
  if (view === 'audit') await audit();
});

$('#createForm').onsubmit = async e => {
  e.preventDefault();
  const form = e.currentTarget;
  const data = new FormData(form);
  const notice = $('#createMessage');
  const invalid = (name, text) => {
    message(notice, text, true);
    form.elements[name].focus();
  };
  if (!data.get('title').trim()) return invalid('title', '契約件名を入力してください。');
  if (!data.get('pdf').name) return invalid('pdf', '契約書のPDFを選択してください。');
  if (!data.get('companyName').trim()) return invalid('companyName', '自社名またはご自身の氏名を入力してください。');
  if (!data.get('signerName').trim()) return invalid('signerName', '署名するクライアントの氏名を入力してください。');
  if (!/^\S+@\S+\.\S+$/.test(data.get('signerEmail').trim())) {
    return invalid('signerEmail', 'クライアントのメールアドレスを正しく入力してください。');
  }
  const submit = form.querySelector('button');
  submit.disabled = true;
  tabs.forEach(tab => tab.disabled = true);
  message(notice, '下書きを作成しています…');
  try {
    const draft = await api('/api/contracts', { method: 'POST', body: data });
    form.reset();
    message(notice, '');
    showView('contracts');
    activeId = draft.id;
    window.scrollTo(0, 0);
    await contracts();
    $('.currentContract [data-action=send]')?.focus({ preventScroll: true });
  } catch (err) {
    const pdfError = err.message.startsWith('A PDF up to');
    message(notice, pdfError ? '10MB以下のPDFを選択してください。' :
      '下書きの作成を確認できませんでした。再度作成する前に、契約一覧をご確認ください。', true);
  } finally {
    submit.disabled = false;
    tabs.forEach(tab => tab.disabled = false);
  }
};

const states = {
  draft: { label: '下書き', detail: 'URL未発行', step: 2, note: 'の下書きを作成しました。内容を確認し、署名URLを発行してください。' },
  sent: { label: '署名待ち', detail: 'URL発行済み', step: 3, note: 'は署名待ちです。相手が署名したら「一覧を更新」で確認できます。' },
  signed: { label: '署名完了', step: 4, note: 'の署名が完了しました。署名済みPDFを確認できます。' },
  void: { label: '破棄済み' }
};

function mailStatus(kind, status, at) {
  const result = { accepted: '送信済み', failed: '送信失敗', unknown: '要確認' }[status] ?? '記録なし';
  const time = at ? new Date(at).toLocaleString('ja-JP', {timeZone:'Asia/Tokyo',dateStyle:'short',timeStyle:'short'}) : '';
  return `<small class="mailStatus ${esc(status)}">${kind} <span>${result}</span>${time ? `<br>${time}` : ''}</small>`;
}

function contractRow(c) {
  const { label = '状態不明', detail } = states[c.status] ?? {};
  const id = esc(c.id);
  const path = '/api/contracts/' + encodeURIComponent(c.id);
  return `<tr data-id="${id}" class="${c.id === activeId ? 'currentContract' : ''}">
    <td><strong>${esc(c.title)}</strong><span class="hash">${id}</span>${c.source_system === 'legacy_supabase' ? '<small>旧サービス移行</small>' : ''}</td>
    <td><span class="signerName">${esc(c.signer_name)}</span><small>${esc(c.signer_email)}</small>
      ${['draft', 'sent'].includes(c.status) && c.signer_name
        ? `<button type="button" class="saveGuide" aria-label="${esc(c.signer_name)}様の署名ガイドを保存（PNG）">署名ガイドを保存（PNG）</button>` : ''}
    </td>
    <td><span class="status ${esc(c.status)}">${label}</span>${detail ? `<small>${detail}</small>` : ''}
      ${c.invitation_status || c.status === 'sent' || c.status === 'signed' ? mailStatus('依頼メール', c.invitation_status, c.invitation_at) : ''}
      ${c.status === 'signed' ? mailStatus('社内通知', c.completion_event?.replace(/^completion_mail_/, ''), c.completion_at) : ''}
    </td>
    <td>${new Date(c.created_at).toLocaleDateString('ja-JP')}<small>${new Date(c.created_at).toLocaleTimeString('ja-JP')}</small></td>
    <td><div class="actions">
      ${c.status === 'draft' ? `<button data-action="send">署名URLを発行</button>` : ''}
      ${c.status === 'sent' ? `<button class="secondary" data-action="reissue">署名URLを再発行</button>` : ''}
      <a class="button secondary" href="${path}/pdf" target="_blank">原本PDF</a>
      ${c.signed_pdf_path ? `<a class="button" href="${path}/signed-pdf" target="_blank">署名済みPDF</a>` : ''}
      ${c.certificate_path ? `<a class="button secondary" href="${path}/certificate" target="_blank">証明書</a>` : ''}
      ${['draft', 'sent'].includes(c.status) ? `<button class="danger" data-action="void">破棄</button>` : ''}
    </div></td>
  </tr>`;
}

const table = $('#contractRows');
const refresh = $('#refresh');
const contractNotice = $('#contractMessage');

async function contracts() {
  refresh.disabled = true;
  try {
    const rows = await api('/api/contracts');
    table.innerHTML = rows.map(contractRow).join('') ||
      '<tr><td colspan="5">「新規契約」から下書きを作成してください。</td></tr>';
    if (!activeId) return;
    const current = rows.find(c => c.id === activeId);
    const state = states[current?.status];
    if (!state?.step) {
      activeId = null;
      showStep(0);
      message(contractNotice, '');
      return;
    }
    showStep(current.status === 'sent' && current.invitation_status === 'accepted' ? 4 : state.step);
    message(contractNotice, `「${current.title}」${state.note}`);
  } catch {
    table.innerHTML = '<tr><td colspan="5">一覧を取得できませんでした。「一覧を更新」を押してください。</td></tr>';
  } finally {
    refresh.disabled = false;
  }
}

refresh.onclick = () => contracts();
table.onclick = async event => {
  const guide = event.target.closest('.saveGuide');
  if (guide) return downloadSigningGuide(guide.closest('td').querySelector('.signerName').textContent);
  const button = event.target.closest('button[data-action]');
  if (!button || refresh.disabled) return;
  const action = button.dataset.action;
  if (action === 'reissue' && !confirm('再発行すると、以前の署名URLは使えなくなります。再発行しますか？')) return;
  if (action === 'void' && !confirm('この契約を破棄しますか？')) return;
  const row = button.closest('tr');
  const id = row.dataset.id;
  const buttons = [...tabs, refresh, ...table.querySelectorAll('button')];
  buttons.forEach(b => b.disabled = true);
  message(contractNotice, '');
  try {
    const result = await api(`/api/contracts/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
    if (action === 'void') {
      activeId = null;
      showStep(0);
      message(contractNotice, '契約を破棄しました。');
    } else {
      activeId = id;
      showLink(row, result, action === 'reissue');
    }
    await contracts();
  } catch {
    message(contractNotice, '操作の結果を確認できませんでした。「一覧を更新」で契約の状態をご確認ください。', true);
  } finally {
    buttons.forEach(b => b.disabled = false);
  }
};

const dialog = $('#linkDialog');
const urlField = $('#signingUrl');
const sendMail = $('#sendMail');
const backToLink = $('#backToLink');
const mailMessage = $('#mailMessage');
function selectPanel(review) {
  $('#linkPanel').hidden = review;
  $('#mailPanel').hidden = !review;
  dialog.setAttribute('aria-labelledby', review ? 'mailTitle' : 'linkTitle');
  dialog.setAttribute('aria-describedby', review ? 'mailHelp' : 'linkHelp');
  dialog.scrollTop = 0;
  $(review ? '#mailTitle' : '#linkTitle').focus();
}

function showLink(row, result, reissued) {
  showStep(3);
  $('#linkTitle').textContent = reissued ? '署名URLを再発行しました' : '署名URLを発行しました';
  $('#linkHelp').textContent = '案内メールはまだ送信していません。宛先と文面を確認して送信するか、URLをコピーしてお送りください。';
  $('#linkContract').textContent = row.querySelector('strong').textContent;
  const signerName = row.querySelector('.signerName').textContent;
  $('#linkRecipient').textContent = `${signerName}（${result.recipient}）`;
  $('#linkGuide').onclick = () => downloadSigningGuide(signerName);
  $('#linkExpiry').textContent = new Date(result.expiresAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' }) + '（日本時間）';
  urlField.value = result.signingUrl;
  const { mail, valid, configured } = result;
  const issue = !valid ? '宛先または契約情報を確認してください。' :
    !configured ? '送信設定が完了していません。URLのコピーとガイドの保存は利用できます。' : '';
  sendMail.disabled = Boolean(issue);
  sendMail.textContent = 'この内容で送信';
  backToLink.textContent = '戻る';
  backToLink.onclick = () => selectPanel(false);
  message(mailMessage, issue, Boolean(issue));
  if (issue) $('#linkHelp').textContent = issue;
  $('#previewMail').hidden = !mail;
  $('#previewMail').onclick = () => {
    $('#mailFrom').textContent = `${mail.from.name} <${mail.from.email}>`;
    $('#mailTo').textContent = `${signerName} 様 <${mail.to}>`;
    $('#mailCc').textContent = mail.cc || '未設定';
    $('#mailHelp').textContent = mail.cc ? 'CCにも同じ署名URLと氏名入りのガイドを送ります。' : 'CCの設定が必要です。';
    $('#mailSubject').textContent = mail.subject;
    $('#mailBody').textContent = mail.text;
    $('#mailGuide').replaceChildren(signingGuide(signerName));
    selectPanel(true);
  };
  sendMail.onclick = () => sendInvitation(row.dataset.id, result);
  dialog.showModal();
  selectPanel(false);
}

async function sendInvitation(id, result) {
  if (sendMail.disabled) return;
  sendMail.disabled = backToLink.disabled = true;
  sendMail.textContent = '送信中…';
  message(mailMessage, 'メールサーバーの応答を待っています。');
  let status = 'unknown';
  try {
    const token = new URL(result.signingUrl).searchParams.get('token');
    const guide = $('#mailGuide canvas').toDataURL('image/png').split(',')[1];
    const response = await api(`/api/contracts/${encodeURIComponent(id)}/invite`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, confirmation: result.confirmation, guide })
    });
    status = response.status;
  } catch {
    // Do not repeat a request after a disconnect. Check the persisted outcome.
  }
  const accepted = status === 'accepted';
  const note = accepted ? 'メールサーバーが案内を受け付けました。相手への到着は確認できません。' :
    status === 'failed' ? '送信できませんでした。送信設定と宛先を確認してください。' :
      '送信結果を確認できません。一覧の記録を確認し、重複送信を避けてください。';
  message(mailMessage, note, !accepted);
  if (accepted) mailMessage.firstElementChild.classList.add('accepted');
  $('#linkHelp').textContent = note;
  sendMail.textContent = accepted ? '送信済み' : status === 'failed' ? 'もう一度送信' : '結果を要確認';
  sendMail.disabled = status !== 'failed';
  if (accepted) {
    backToLink.textContent = '閉じる';
    backToLink.onclick = () => dialog.close();
  }
  backToLink.disabled = false;
  mailMessage.scrollIntoView({ block: 'nearest' });
  await contracts();
}

dialog.oncancel = event => { if (backToLink.disabled) event.preventDefault(); };

$('#copyLink').onclick = async () => {
  try {
    await navigator.clipboard.writeText(urlField.value);
    message($('#copyMessage'), 'URLをコピーしました。');
  } catch {
    urlField.select();
    message($('#copyMessage'), '選択したURLを手動でコピーしてください。', true);
  }
};
$('#closeLink').onclick = () => dialog.close();
dialog.onclose = () => {
  urlField.value = '';
  $('#attachment').open = false;
  $('#mailBody').textContent = '';
  $('#mailGuide').replaceChildren();
  sendMail.onclick = $('#previewMail').onclick = $('#linkGuide').onclick = null;
  selectPanel(false);
  message($('#copyMessage'), '');
  refresh.focus({ preventScroll: true });
};

async function audit(){const rows=await api('/api/audit');$('#auditRows').innerHTML=rows.map(x=>`<tr><td>${new Date(x.occurred_at).toLocaleString('ja-JP')}<br><small>${x.source_system==='legacy_supabase'?'旧サービス':'Cloudflare'}</small></td><td>${esc(x.event_type)}<br><span class="hash">${esc(x.contract_id)}</span></td><td>${esc(x.actor_type)}<br>${esc(x.actor_reference)}</td><td class="hash">${esc(x.previous_hash)}<br>↓<br>${esc(x.record_hash)}</td></tr>`).join('')}
boot();
