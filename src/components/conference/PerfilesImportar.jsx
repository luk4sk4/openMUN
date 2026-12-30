import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, AlertTriangle, CheckCircle2, Download, FileUp, Upload, X } from 'lucide-react';
import { leerTexto } from '../../utils/leerTexto';
import { buildCsv, parseProfileRows } from '../../utils/profileCodes';

const PREVIEW_STEP = 100;

// Reads CSV, TSV or Excel with the spreadsheet library the country importer already uses.
async function readMatrix(source) {
  const module = await import('xlsx');
  const XLSX = module.default || module;
  // The library reads a text file without a byte order mark in the wrong alphabet: it gets it as text.
  const text = typeof source === 'string' ? source : /\.(csv|tsv|txt)$/i.test(source.name) ? await leerTexto(source) : null;
  const workbook = text !== null
    ? XLSX.read(text, { type: 'string', raw: true })
    : XLSX.read(await source.arrayBuffer(), { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return sheet ? XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false, blankrows: false }) : [];
}

const PerfilesImportar = ({ committees, countries, loadCountries, roleLabel, onImport }) => {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [matrix, setMatrix] = useState(null);
  const [readError, setReadError] = useState(null);
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);
  const [visible, setVisible] = useState(PREVIEW_STEP);

  // null until the person decides. By default a first sheet sets everything up; with committees already
  // there, a name that matches none is more likely a typo than a new committee.
  const [createChoice, setCreateChoice] = useState(null);
  const [addCountries, setAddCountries] = useState(true);
  const createCommittees = createChoice ?? committees.length === 0;

  const parsed = useMemo(() => (matrix ? parseProfileRows(matrix, committees, { countries, createCommittees }) : null),
    [matrix, committees, countries, createCommittees]);
  const missingCountries = parsed ? parsed.newCountries.reduce((sum, item) => sum + item.countries.length, 0) : 0;
  const valid = parsed ? parsed.rows.filter(row => row.input) : [];
  const withErrors = parsed ? parsed.rows.length - valid.length : 0;
  const withWarnings = parsed ? parsed.rows.filter(row => row.input && row.warnings.some(code => code !== 'countryUnknown' || !addCountries)).length : 0;

  useEffect(() => {
    if (!parsed) return;
    loadCountries([...new Set(parsed.rows.filter(row => row.role === 'delegate' && row.committeeId).map(row => row.committeeId))]);
  }, [parsed, loadCountries]);

  const preview = async source => {
    setReading(true);
    setReadError(null);
    setResult(null);
    setVisible(PREVIEW_STEP);
    try {
      setMatrix(await readMatrix(source));
    } catch {
      setMatrix(null);
      setReadError(t('profiles.import.readError'));
    } finally {
      setReading(false);
    }
  };

  const handleFile = event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setFileName(file.name);
    setText('');
    preview(file);
  };

  const reset = () => {
    setMatrix(null);
    setFileName('');
    setText('');
    setReadError(null);
    setCreateChoice(null);
    setAddCountries(true);
  };

  const handleImport = async () => {
    if (!valid.length || importing) return;
    setImporting(true);
    setResult(null);
    const { created, error } = await onImport(matrix, { createCommittees, addCountries });
    setImporting(false);
    if (error) {
      setResult({ type: 'error', message: t('profiles.import.partial', { done: created.length, total: valid.length, reason: error.message }) });
      return;
    }
    reset();
    setResult({ type: 'success', message: t('profiles.import.done', { total: created.length }) });
  };

  // Example rows in the interface language; the importer accepts Spanish and English names.
  const templateRows = () => {
    const committee = committees.find(c => c.id)?.id || t('profiles.template.committeeId');
    return [
      [t('profiles.template.role'), t('profiles.template.name'), t('profiles.template.committee'), t('profiles.template.country'), t('profiles.template.team')],
      [t('profiles.template.delegateRole'), t('profiles.template.delegateName'), committee, t('profiles.template.delegateCountry'), t('profiles.template.teamName')],
      [t('profiles.template.facultyRole'), t('profiles.template.facultyName'), '', '', t('profiles.template.teamName')],
      [t('profiles.template.chairRole'), t('profiles.template.chairName'), committee, '', ''],
      [t('profiles.template.staffRole'), t('profiles.template.staffName'), '', '', '']
    ];
  };

  const handleTemplate = () => {
    const [header, ...rows] = templateRows();
    const url = URL.createObjectURL(new Blob([buildCsv(header, rows)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = t('profiles.template.fileName') + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const issueText = row => [
    ...row.errors.map(code => ({ code, kind: 'error', text: t('profiles.errors.' + code) })),
    // A delegation the import is about to add is not a problem of its row.
    ...row.warnings.filter(code => code !== 'countryUnknown' || !addCountries).map(code => ({ code, kind: 'warning', text: t('profiles.warnings.' + code) }))
  ];

  return (
    <div className="perfiles-root">
      <p className="perfiles-help" style={{ margin: 0 }}>{t('profiles.import.help')}</p>

      <details className="perfiles-details">
        <summary>{t('profiles.import.formatTitle')}</summary>
        <p className="perfiles-help">{t('profiles.import.formatHelp')}</p>
        <pre>{templateRows().map(row => row.join(',')).join('\n')}</pre>
      </details>

      <div className="perfiles-actions">
        <label className="perfiles-btn perfiles-file">
          <FileUp size={15} aria-hidden="true" />
          {t('profiles.import.chooseFile')}
          <input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,text/csv" onChange={handleFile} disabled={reading || importing} />
        </label>
        <button type="button" className="perfiles-btn" onClick={handleTemplate}>
          <Download size={15} aria-hidden="true" /> {t('profiles.import.template')}
        </button>
        {fileName && <span className="perfiles-count">{fileName}</span>}
      </div>

      <div className="perfiles-field">
        <label className="perfiles-label" htmlFor="perfiles-import-text">{t('profiles.import.pasteLabel')}</label>
        <textarea
          id="perfiles-import-text"
          className="perfiles-textarea"
          value={text}
          onChange={event => setText(event.target.value)}
          placeholder={t('profiles.import.pastePlaceholder')}
          spellCheck={false}
        />
        <div className="perfiles-actions" style={{ marginTop: 8 }}>
          <button type="button" className="perfiles-btn" onClick={() => { setFileName(''); preview(text); }} disabled={!text.trim() || reading || importing}>
            <Upload size={15} aria-hidden="true" /> {t('profiles.import.preview')}
          </button>
        </div>
      </div>

      {reading && <p className="perfiles-count" role="status">{t('profiles.import.reading')}</p>}

      {readError && (
        <div className="perfiles-message perfiles-message-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" /><span>{readError}</span>
        </div>
      )}

      {result && (
        <div className={`perfiles-message perfiles-message-${result.type}`} role={result.type === 'error' ? 'alert' : 'status'}>
          {result.type === 'error' ? <AlertCircle size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
          <span>{result.message}</span>
        </div>
      )}

      {parsed && parsed.missing.length > 0 && (
        <div className="perfiles-message perfiles-message-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{t('profiles.import.missingColumns', { columns: parsed.missing.map(field => t('profiles.fields.' + field)).join(', ') })}</span>
        </div>
      )}

      {parsed && !parsed.missing.length && (
        <>
          <div className="perfiles-summary" role="status">
            <span>{t('profiles.import.rows', { total: parsed.rows.length })}</span>
            <span><i className="perfiles-dot perfiles-dot-ok" aria-hidden="true" />{t('profiles.import.ready', { total: valid.length })}</span>
            <span><i className="perfiles-dot perfiles-dot-error" aria-hidden="true" />{t('profiles.import.withErrors', { total: withErrors })}</span>
            {withWarnings > 0 && <span><i className="perfiles-dot perfiles-dot-warning" aria-hidden="true" />{t('profiles.import.withWarnings', { total: withWarnings })}</span>}
          </div>

          {parsed.newCommittees.length > 0 && (
            <div className="perfiles-setup">
              <label>
                <input type="checkbox" checked={createCommittees} disabled={importing} onChange={event => setCreateChoice(event.target.checked)} />
                {t('profiles.import.newCommittees', { count: parsed.newCommittees.length })}
              </label>
              <p className="perfiles-help">{t('profiles.import.newCommitteesHelp')}</p>
              <ul>
                {parsed.newCommittees.map(item => (
                  <li key={item.key}><strong>{item.name}</strong> · {[t('counts.people', { count: item.rows }), t('counts.delegations', { count: item.countries.length })].join(', ')}</li>
                ))}
              </ul>
            </div>
          )}

          {missingCountries > 0 && (
            <div className="perfiles-setup">
              <label>
                <input type="checkbox" checked={addCountries} disabled={importing} onChange={event => setAddCountries(event.target.checked)} />
                {t('profiles.import.newCountries', { count: missingCountries })}
              </label>
              <p className="perfiles-help">{t('profiles.import.newCountriesHelp')}</p>
              <ul>
                {parsed.newCountries.map(item => (
                  <li key={item.committeeId}><strong>{item.committeeName}</strong> · {item.countries.join(', ')}</li>
                ))}
              </ul>
            </div>
          )}

          {parsed.rows.length > 0 && (
            <div className="perfiles-preview" role="table" aria-label={t('profiles.import.previewTitle')}>
              <div className="perfiles-row perfiles-row-head" role="row">
                <span role="columnheader">{t('profiles.import.line')}</span>
                <span role="columnheader">{t('profiles.fields.name')}</span>
                <span role="columnheader">{t('profiles.fields.role')}</span>
                <span role="columnheader">{t('profiles.fields.committee')}</span>
                <span role="columnheader">{t('profiles.fields.country')} · {t('profiles.fields.team')}</span>
                <span role="columnheader">{t('profiles.import.check')}</span>
              </div>
              {parsed.rows.slice(0, visible).map(row => {
                const issues = issueText(row);
                return (
                  <div className="perfiles-row" role="row" key={row.line}>
                    <span className="perfiles-cell perfiles-preview-line" role="cell">
                      <span className="perfiles-cell-label">{t('profiles.import.line')}</span>{row.line}
                    </span>
                    <span className="perfiles-cell perfiles-cell-name" role="cell">{row.name || '—'}</span>
                    <span className="perfiles-cell" role="cell">
                      <span className="perfiles-cell-label">{t('profiles.fields.role')}</span>
                      {row.role ? roleLabel(row.role, row.committeeId) : (row.roleText || '—')}
                    </span>
                    <span className="perfiles-cell" role="cell">
                      <span className="perfiles-cell-label">{t('profiles.fields.committee')}</span>
                      {row.committeeName || row.committeeText || (row.role === 'staff' ? t('profiles.wholeConference') : '—')}
                    </span>
                    <span className="perfiles-cell" role="cell">
                      <span className="perfiles-cell-label">{t('profiles.fields.country')}</span>
                      {[row.country, row.team].filter(Boolean).join(' · ') || '—'}
                    </span>
                    <span className="perfiles-cell perfiles-cell-issues" role="cell">
                      {issues.length === 0 ? (
                        <span className="perfiles-status perfiles-status-ok"><CheckCircle2 size={14} aria-hidden="true" />{t('profiles.import.rowReady')}</span>
                      ) : (
                        <ul className="perfiles-issues">
                          {issues.map(issue => (
                            <li key={issue.code} className={`perfiles-status perfiles-status-${issue.kind}`} style={{ whiteSpace: 'normal' }}>
                              {issue.kind === 'error' ? <AlertCircle size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
                              {issue.text}
                            </li>
                          ))}
                        </ul>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {parsed.rows.length > visible && (
            <button type="button" className="perfiles-btn" onClick={() => setVisible(count => count + PREVIEW_STEP)} style={{ alignSelf: 'flex-start' }}>
              {t('profiles.showMore', { shown: visible, total: parsed.rows.length })}
            </button>
          )}

          <div className="perfiles-actions">
            <button type="button" className="perfiles-btn perfiles-btn-primary" onClick={handleImport} disabled={!valid.length || importing}>
              <Upload size={15} aria-hidden="true" />
              {importing ? t('profiles.import.importing') : t('profiles.import.submit', { total: valid.length })}
            </button>
            <button type="button" className="perfiles-btn" onClick={reset} disabled={importing}>
              <X size={15} aria-hidden="true" /> {t('profiles.import.discard')}
            </button>
            {withErrors > 0 && <span className="perfiles-count">{t('profiles.import.skipNote')}</span>}
          </div>
        </>
      )}

      {committees.length === 0 && (
        <div className="perfiles-message perfiles-message-warning" role="note">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{t('profiles.noCommittees')}</span>
        </div>
      )}
    </div>
  );
};

export default PerfilesImportar;
