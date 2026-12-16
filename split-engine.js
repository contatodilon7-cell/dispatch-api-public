// language: Node 22+ ESM | Dispatch v3.1 — Split 50/50 Financial Ledger, Tracked Links (/r/), Payment Claim Trap & Read-Only Partner Statement
export const DEFAULT_SPLIT_CONFIG = {
  enabled: true,
  partnerName: 'Parceiro',
  operatorPct: 50,
  partnerPct: 50,
  gatewayFeePct: 0,
  gatewayFeeFixed: 0,
  currency: 'BRL',
  attributionHours: 72,
  autoTrackLinks: true,
  autoReconcileNoctra: true,
  noctraProjectId: '',
  alertDivergenceMin: 30,
  alertSilenceClicks: 15,
  alertSilenceHours: 12,
  shareEnabled: true,
};

export function roundMoney(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 100) / 100;
}

export function formatCurrency(amount, currency = 'BRL') {
  const num = Number(amount || 0);
  const cur = String(currency || 'BRL').toUpperCase();
  const locale = cur === 'MXN' ? 'es-MX' : cur === 'USD' ? 'en-US' : 'pt-BR';
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: cur }).format(Number.isFinite(num) ? num : 0);
  } catch {
    return `${cur} ${(Number.isFinite(num) ? num : 0).toFixed(2)}`;
  }
}

export function calculateSplitAmounts(grossAmount, cfg = {}) {
  const gross = Math.max(0, roundMoney(grossAmount));
  const feePct = Math.max(0, Math.min(80, Number(cfg.gatewayFeePct || 0)));
  const feeFixed = Math.max(0, Number(cfg.gatewayFeeFixed || 0));
  const rawFee = gross > 0 ? roundMoney(gross * (feePct / 100) + feeFixed) : 0;
  const fee = Math.min(gross, rawFee);
  const net = Math.max(0, roundMoney(gross - fee));
  const operatorPct = Math.max(0, Math.min(100, Number(cfg.operatorPct ?? 50)));
  const operatorShare = roundMoney(net * (operatorPct / 100));
  const partnerShare = Math.max(0, roundMoney(net - operatorShare));
  return { gross, fee, net, operatorPct, operatorShare, partnerShare };
}

function normalizeClaimText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const PAYMENT_CLAIM_PATTERNS = [
  /\b(ja\s+)?paguei\b/,
  /\bfiz\s+o?\s*(pix|pagamento|deposito|boleto|ted|doc|spei)\b/,
  /\b(mandei|enviei|passei|realizei|efetuei)\s+o?\s*(pix|pagamento|comprovante|recibo|valor|spei)\b/,
  /\bpix\s+(feito|pago|enviado|concluido|realizado)\b/,
  /\b(comprovante|recibo|comprobante)\b/,
  /\b(acabei\s+de\s+pagar|pagamento\s+(feito|realizado|efetuado|aprovado|confirmado|concluido))\b/,
  /\bboleto\s+pago\b/,
  /\btransferi(do)?\b/,
  /\b(ya\s+)?pague\b/,
  /\bhice\s+(el\s+)?(pago|spei|deposito|transferencia)\b/,
  /\btransferencia\s+(hecha|enviada|realizada|lista)\b/,
  /\bspei\s+(enviado|hecho|realizado|pagado|listo)\b/,
  /\blisto\s*(ya\s*)?pag(ado|ue)\b/,
];

export function detectPaymentClaim({ text = '', mediaType = '', hasRecentSend = false } = {}) {
  const norm = normalizeClaimText(text);
  for (const rx of PAYMENT_CLAIM_PATTERNS) {
    if (rx.test(norm)) {
      return {
        isClaim: true,
        reason: mediaType ? `Lead enviou ${mediaType === 'document' ? 'PDF/documento' : 'imagem'} + menção de pagamento` : 'Lead afirmou pagamento no WhatsApp',
      };
    }
  }
  if (hasRecentSend && (mediaType === 'image' || mediaType === 'document')) {
    return {
      isClaim: true,
      reason: mediaType === 'document'
        ? 'Lead com disparo recente enviou PDF/documento (possível comprovante)'
        : 'Lead com disparo recente enviou imagem (possível comprovante)',
    };
  }
  return { isClaim: false, reason: '' };
}

const URL_EXTRACT_RX = /https?:\/\/[^\s<>"'`)\]]+/gi;

export function wrapMessageUrls({ text, workspaceId, phone = '', name = '', orderRef = '', offerName = '', baseUrl = '', store }) {
  const rawText = String(text || '');
  const cleanBase = String(baseUrl || '').replace(/\/+$/, '');
  if (!rawText || !cleanBase || !store) return { text: rawText, linksCreated: [] };

  const created = [];
  const wrapped = rawText.replace(URL_EXTRACT_RX, (matched) => {
    // Strip trailing sentence punctuation cleanly so we preserve punctuation outside URL
    let url = matched;
    let trail = '';
    while (/[.,;:!?]$/.test(url)) {
      trail = url.slice(-1) + trail;
      url = url.slice(0, -1);
    }
    try {
      const u = new URL(url);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return matched;
      // Never double-wrap our own /r/ redirect links
      if (u.origin === cleanBase && /^\/r\/[a-z0-9_-]+$/i.test(u.pathname)) return matched;
      const link = store.createTrackedLink(workspaceId, {
        phone,
        leadName: name,
        orderRef,
        offerName,
        targetUrl: url,
      });
      created.push(link);
      return `${cleanBase}/r/${link.code}${trail}`;
    } catch {
      return matched;
    }
  });

  return { text: wrapped, linksCreated: created };
}

export function formatSplitLedgerCsv(summary) {
  const esc = (v) => {
    const s = String(v ?? '').replace(/\r?\n/g, ' ').trim();
    return /[;"\t,]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const header = [
    'id', 'paid_at', 'source', 'offer', 'customer', 'phone', 'order_ref',
    'status', 'attributed', 'currency', 'gross', 'fee', 'net',
    'operator_pct', 'operator_share', 'partner_share', 'settlement_id', 'proof',
  ].join(';');

  const rows = (summary?.paidItems || []).map((it) => [
    it.id,
    it.paidAt,
    it.source,
    it.offerName,
    it.customerName,
    it.phone,
    it.orderRef,
    it.status,
    it.attributed ? 'sim' : 'organico',
    it.currency,
    Number(it.grossAmount || 0).toFixed(2),
    Number(it.feeAmount || 0).toFixed(2),
    Number(it.netAmount || 0).toFixed(2),
    Number(it.operatorPct || 0),
    Number(it.operatorShare || 0).toFixed(2),
    Number(it.partnerShare || 0).toFixed(2),
    it.settlementId || '',
    it.proofNote || '',
  ].map(esc).join(';'));

  return [header, ...rows].join('\n');
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtDateBr(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 16);
  }
}

export function renderPublicStatementHtml({ workspaceName, summary }) {
  const cfg = summary.config || DEFAULT_SPLIT_CONFIG;
  const t = summary.totals || {};
  const cur = cfg.currency || 'BRL';
  const paidRows = (summary.paidItems || []).filter((i) => i.attributed);
  const settlements = summary.settlements || [];
  const generatedAt = fmtDateBr(new Date().toISOString());

  const statusTag = (st) => {
    if (st === 'settled') return '<span class="tag ok">FECHADO</span>';
    if (st === 'refunded') return '<span class="tag err">ESTORNADO</span>';
    if (st === 'disputed') return '<span class="tag warn">EM DISPUTA</span>';
    return '<span class="tag ok">PAGO · ABERTO</span>';
  };

  const rowsHtml = paidRows.length
    ? paidRows.map((it) => `
      <tr>
        <td class="mono">${escapeHtml(fmtDateBr(it.paidAt))}</td>
        <td>
          <strong>${escapeHtml(it.customerName || 'Cliente')}</strong><br/>
          <span class="sub mono">+${escapeHtml(it.phone)}</span>
        </td>
        <td>
          ${escapeHtml(it.offerName || '—')}<br/>
          <span class="sub mono">${escapeHtml(it.source.toUpperCase())}${it.orderRef ? ' · ' + escapeHtml(it.orderRef) : ''}</span>
        </td>
        <td class="mono">${escapeHtml(formatCurrency(it.grossAmount, it.currency || cur))}</td>
        <td class="mono sub">${escapeHtml(formatCurrency(it.feeAmount, it.currency || cur))}</td>
        <td class="mono"><strong>${escapeHtml(formatCurrency(it.netAmount, it.currency || cur))}</strong></td>
        <td class="mono ok-txt"><strong>${escapeHtml(formatCurrency(it.operatorShare, it.currency || cur))}</strong></td>
        <td class="mono">${escapeHtml(formatCurrency(it.partnerShare, it.currency || cur))}</td>
        <td>${statusTag(it.status)}</td>
        <td class="sub">${escapeHtml(it.proofNote || 'Atribuído na janela')}</td>
      </tr>`).join('')
    : '<tr><td colspan="10" class="empty">Nenhuma venda recuperada atribuída neste período.</td></tr>';

  const settleHtml = settlements.length
    ? settlements.map((s) => `
      <tr>
        <td><strong>${escapeHtml(s.label)}</strong></td>
        <td class="mono">${escapeHtml(fmtDateBr(s.paidAt))}</td>
        <td class="mono">${Number(s.entriesCount || 0)} venda(s)</td>
        <td class="mono">${escapeHtml(formatCurrency(s.netTotal, s.currency || cur))}</td>
        <td class="mono ok-txt"><strong>${escapeHtml(formatCurrency(s.operatorTotal, s.currency || cur))}</strong></td>
        <td class="mono">${escapeHtml(formatCurrency(s.partnerTotal, s.currency || cur))}</td>
        <td class="sub">${escapeHtml(s.receiptNote || '—')}</td>
      </tr>`).join('')
    : '<tr><td colspan="7" class="empty">Nenhum fechamento registrado ainda.</td></tr>';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Extrato Auditável · Dispatch · ${escapeHtml(workspaceName)}</title>
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #050806; color: #ebf2ee; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 24px 16px 48px; }
    .wrap { max-width: 1120px; margin: 0 auto; }
    .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding-bottom: 18px; border-bottom: 1px solid rgba(255,255,255,0.1); margin-bottom: 20px; }
    .eyebrow { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; letter-spacing: 0.12em; color: #00c247; text-transform: uppercase; margin-bottom: 6px; }
    h1 { margin: 0 0 6px; font-size: 24px; letter-spacing: -0.02em; }
    .meta { font-size: 13px; color: #8c9c93; }
    .rule-pill { display: inline-flex; gap: 8px; flex-wrap: wrap; align-items: center; padding: 8px 12px; border: 1px solid rgba(0,194,71,0.32); border-radius: 8px; background: rgba(0,194,71,0.07); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #d6f5e1; }
    .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 22px; }
    @media (max-width: 780px) { .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .kpi { padding: 14px 16px; border: 1px solid rgba(255,255,255,0.1); border-radius: 10px; background: #0a100c; }
    .kpi.hi { border-color: rgba(0,194,71,0.42); background: linear-gradient(180deg, rgba(0,194,71,0.11), rgba(10,16,12,0.96)); }
    .kpi span { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #8c9c93; margin-bottom: 6px; }
    .kpi strong { display: block; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 21px; color: #f6faf7; }
    .kpi small { display: block; margin-top: 4px; font-size: 11px; color: #7e8f85; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .card { border: 1px solid rgba(255,255,255,0.09); border-radius: 10px; background: #090e0b; overflow: hidden; margin-bottom: 20px; }
    .card-head { padding: 13px 16px; border-bottom: 1px solid rgba(255,255,255,0.08); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .card-head h2 { margin: 0; font-size: 14px; letter-spacing: 0.04em; text-transform: uppercase; color: #d5e0d9; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th { text-align: left; padding: 10px 12px; background: rgba(255,255,255,0.03); color: #8c9c93; font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; border-bottom: 1px solid rgba(255,255,255,0.08); white-space: nowrap; }
    td { padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,0.06); vertical-align: top; }
    tr:last-child td { border-bottom: 0; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .sub { font-size: 11px; color: #7e8f85; }
    .ok-txt { color: #00d250; }
    .tag { display: inline-block; padding: 2px 7px; border-radius: 99px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; font-weight: 700; letter-spacing: 0.04em; white-space: nowrap; }
    .tag.ok { background: rgba(0,194,71,0.16); color: #2ee86c; border: 1px solid rgba(0,194,71,0.34); }
    .tag.warn { background: rgba(245,200,20,0.14); color: #f5c814; border: 1px solid rgba(245,200,20,0.34); }
    .tag.err { background: rgba(255,77,94,0.14); color: #ff6b79; border: 1px solid rgba(255,77,94,0.34); }
    .empty { text-align: center; padding: 24px; color: #6f7f76; }
    .foot { margin-top: 18px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px; font-size: 11.5px; color: #67766d; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="head">
      <div>
        <div class="eyebrow">● DISPATCH · EXTRATO AUDITÁVEL SOMENTE-LEITURA</div>
        <h1>${escapeHtml(workspaceName)} × ${escapeHtml(cfg.partnerName || 'Parceiro')}</h1>
        <div class="meta">Gerado em ${escapeHtml(generatedAt)} · Período: ${Number(summary.days) === 0 ? 'todo o período' : `últimos ${Number(summary.days || 30)} dias`} · Registro imutável de recuperações</div>
      </div>
      <div class="rule-pill">
        <span>Split: ${cfg.operatorPct}% Operação / ${cfg.partnerPct}% Parceiro</span>
        <span>·</span>
        <span>Taxa: ${cfg.gatewayFeePct}% + ${escapeHtml(formatCurrency(cfg.gatewayFeeFixed, cur))}</span>
        <span>·</span>
        <span>Janela: ${cfg.attributionHours}h</span>
      </div>
    </div>

    <div class="kpis">
      <div class="kpi">
        <span>Bruto Recuperado</span>
        <strong>${escapeHtml(formatCurrency(t.grossConfirmed || 0, cur))}</strong>
        <small>${Number(t.confirmedCount || 0)} venda(s) atribuída(s) · ${Number(t.refundedCount || 0)} estorno(s)</small>
      </div>
      <div class="kpi">
        <span>Líquido Pós-Taxas</span>
        <strong>${escapeHtml(formatCurrency(t.netConfirmed || 0, cur))}</strong>
        <small>Taxas descontadas: ${escapeHtml(formatCurrency(t.feeConfirmed || 0, cur))}</small>
      </div>
      <div class="kpi hi">
        <span>Saldo em Aberto (${cfg.operatorPct}%)</span>
        <strong>${escapeHtml(formatCurrency(t.pendingPayoutOperator || 0, cur))}</strong>
        <small>Já liquidado: ${escapeHtml(formatCurrency(t.operatorSettled || 0, cur))}</small>
      </div>
      <div class="kpi">
        <span>Parte do Parceiro (${cfg.partnerPct}%)</span>
        <strong>${escapeHtml(formatCurrency(t.partnerConfirmed || 0, cur))}</strong>
        <small>Cliques rastreados: ${Number(t.trackedClicksTotal || 0)}</small>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h2>Vendas Recuperadas &amp; Atribuídas (${paidRows.length})</h2>
        <span class="sub">Somente vendas confirmadas pela gateway / Noctra com disparo ou clique prévio na janela de ${cfg.attributionHours}h</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Data Pago</th>
              <th>Cliente</th>
              <th>Oferta / Ref</th>
              <th>Bruto</th>
              <th>Taxa</th>
              <th>Líquido</th>
              <th>Operação (${cfg.operatorPct}%)</th>
              <th>Parceiro (${cfg.partnerPct}%)</th>
              <th>Status</th>
              <th>Prova de Atribuição</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h2>Fechamentos &amp; Repasses Registrados (${settlements.length})</h2>
        <span class="sub">Histórico selado de acertos já liquidados</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Fechamento</th>
              <th>Data</th>
              <th>Vendas</th>
              <th>Líquido</th>
              <th>Repasse Operação</th>
              <th>Parte Parceiro</th>
              <th>Observação / Comprovante</th>
            </tr>
          </thead>
          <tbody>${settleHtml}</tbody>
        </table>
      </div>
    </div>

    <div class="foot">
      <span>DISPATCH ENGINE · J &amp; YUBA · SOMENTE-LEITURA</span>
      <span>Em aberto (não pagos ainda): ${Number(t.openRecoveriesCount || 0)} lead(s)</span>
    </div>
  </div>
</body>
</html>`;
}
