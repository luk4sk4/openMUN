import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { QRCodeSVG } from 'qrcode.react';
import { AlertTriangle, Check, ClipboardCopy, Copy, Download, KeyRound, Printer } from 'lucide-react';
import { useConfirm } from '../../context/ConfirmContext';
import { useToast } from '../../context/ToastContext';
import { buildCsv, signInLink } from '../../utils/profileCodes';

const fileSafe = value => String(value || 'openmun').normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').toLowerCase() || 'openmun';

// The Clipboard API is blocked in some embedded or older browsers; selecting a hidden field and
// copying it still works there while the click is being handled.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch { /* fall back below */ }
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  if (!copied) throw new Error('copy');
}

// message(row): what the copy buttons take, when a code alone is not enough to send someone.
// title, onlyOnce, instructions and link(row): what a set of codes that is not personal says, prints and opens (PinesMesa).
// Codes exist only in this panel's memory: the server keeps a digest, never the code itself.
const PerfilesCodigosPanel = ({ codes, conferenceName, describe, onDismiss, message = null, help = null, title = null, instructions = null, onlyOnce = null,
  link: linkOf = row => signInLink(row.codigo) }) => {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { addToast } = useToast();
  const [saved, setSaved] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [printing, setPrinting] = useState(false);

  const rows = codes.map(code => ({ ...code, ...describe(code) }));

  useEffect(() => {
    if (!copiedId) return undefined;
    const timer = setTimeout(() => setCopiedId(null), 2000);
    return () => clearTimeout(timer);
  }, [copiedId]);

  useEffect(() => {
    if (!printing) return undefined;
    const finish = () => {
      document.body.classList.remove('perfiles-printing');
      setPrinting(false);
    };
    document.body.classList.add('perfiles-printing');
    window.addEventListener('afterprint', finish, { once: true });
    window.print();
    return () => {
      window.removeEventListener('afterprint', finish);
      document.body.classList.remove('perfiles-printing');
    };
  }, [printing]);

  const copy = async (text, id) => {
    try {
      await copyText(text);
      setCopiedId(id);
      if (id === 'all') setSaved(true);
    } catch {
      addToast(t('profiles.codes.copyFailed'), 'error');
    }
  };

  const header = [t('profiles.fields.name'), t('profiles.fields.role'), t('profiles.fields.committee'), t('profiles.fields.country'),
    t('profiles.fields.team'), t('profiles.fields.code')];
  const table = rows.map(row => [row.nombre, row.role, row.committee, row.country, row.team, row.codigo]);

  const handleDownload = () => {
    const url = URL.createObjectURL(new Blob([buildCsv(header, table)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${t('profiles.codes.fileName')}_${fileSafe(conferenceName)}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setSaved(true);
  };

  const handlePrint = () => {
    setSaved(true);
    setPrinting(true);
  };

  const handleDismiss = async () => {
    if (!saved) {
      const ok = await confirm({
        title: t('profiles.codes.closeTitle'),
        message: t('profiles.codes.closeMessage'),
        confirmText: t('profiles.codes.closeConfirm'),
        cancelText: t('common.cancel'),
        type: 'warning'
      });
      if (!ok) return;
    }
    onDismiss();
  };

  return (
    <section className="perfiles-section perfiles-codes" aria-labelledby="perfiles-codes-title">
      <div className="perfiles-section-head">
        <div>
          <h3 id="perfiles-codes-title" className="perfiles-title">
            <KeyRound size={18} aria-hidden="true" />
            {title || t('profiles.codes.title', { total: rows.length })}
          </h3>
          <p className="perfiles-help">{help || t('profiles.codes.help')}</p>
        </div>
        <div className="perfiles-actions">
          <button type="button" className="perfiles-btn perfiles-btn-primary" onClick={handleDownload}>
            <Download size={15} aria-hidden="true" /> {t('profiles.codes.download')}
          </button>
          <button type="button" className="perfiles-btn" onClick={handlePrint}>
            <Printer size={15} aria-hidden="true" /> {t('profiles.codes.print')}
          </button>
          <button
            type="button"
            className="perfiles-btn"
            onClick={() => copy(message ? rows.map(message).join('\n\n') : table.map(row => row.join('\t')).join('\n'), 'all')}
          >
            {copiedId === 'all' ? <Check size={15} aria-hidden="true" /> : <ClipboardCopy size={15} aria-hidden="true" />}
            {copiedId === 'all' ? t('common.copied') : t('profiles.codes.copyAll')}
          </button>
          <button type="button" className="perfiles-btn" onClick={handleDismiss}>
            {t('profiles.codes.done')}
          </button>
        </div>
      </div>

      <div className="perfiles-message perfiles-message-warning" role="note">
        <AlertTriangle size={16} aria-hidden="true" />
        <span>{onlyOnce || t('profiles.codes.onlyOnce')}</span>
      </div>

      <div className="perfiles-codes-list">
        {rows.map(row => (
          <div className="perfiles-code-row" key={row.id}>
            <div className="perfiles-cell">
              <div className="perfiles-cell-name">{row.nombre}</div>
              <div className="perfiles-cell-muted">{[row.role, row.committee, row.country, row.team].filter(Boolean).join(' · ')}</div>
            </div>
            <span className="perfiles-code">{row.codigo}</span>
            <span aria-live="polite" className="perfiles-status perfiles-status-ok">
              {copiedId === row.id && <><Check size={14} aria-hidden="true" />{t('common.copied')}</>}
            </span>
            <button
              type="button"
              className="perfiles-btn perfiles-btn-icon"
              onClick={() => copy(message ? message(row) : row.codigo, row.id)}
              aria-label={t('profiles.codes.copyOne', { name: row.nombre })}
              title={t('profiles.codes.copyOne', { name: row.nombre })}
            >
              <Copy size={15} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      {printing && createPortal(
        <div className="perfiles-print-sheet">
          <h1>{conferenceName}</h1>
          <p>{instructions || t('profiles.print.instructions', { url: window.location.origin + window.location.pathname + '?mode=join' })}</p>
          <div className="perfiles-print-grid">
            {rows.map(row => (
              <div className="perfiles-print-card" key={row.id}>
                <strong>{row.nombre}</strong>
                <span>{[row.role, row.committee, row.country, row.team].filter(Boolean).join(' · ')}</span>
                <QRCodeSVG value={linkOf(row)} size={104} level="M" marginSize={1} title={row.codigo} />
                <span className="perfiles-print-code">{row.codigo}</span>
              </div>
            ))}
          </div>
        </div>,
        document.body
      )}
    </section>
  );
};

export default PerfilesCodigosPanel;
