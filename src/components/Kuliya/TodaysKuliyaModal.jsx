import React, { useState, useEffect, useCallback } from 'react';
import api from '../../api';
import { tr } from '../../i18n/language';
import { billDate } from '../../utils/billDate';
import { printHtml } from '../../utils/printHtml';

// Today's Bag Cost (Master Files): the day's total bag cost (kuliya) and the workers who share it,
// with each one's salary, saved per day (kuliya_workers). A new day starts from the last saved names.

const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
};
const money = (v) => num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (v) => Math.round(v * 100) / 100;
const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const apiError = (err) => {
    const errors = err?.response?.data?.errors;
    if (errors) return [...new Set(Object.values(errors).flat())].join(' ');
    return err?.response?.data?.message || tr('Something went wrong. Please try again.', 'දෝෂයක් සිදු විය. නැවත උත්සාහ කරන්න.');
};
const emptyWorker = () => ({ name: '', salary: '' });

const TodaysKuliyaModal = ({ isOpen, onClose }) => {
    const [loading, setLoading] = useState(false);
    const [total, setTotal] = useState(0);
    const [recordCount, setRecordCount] = useState(0);
    const [date, setDate] = useState('');
    const [workers, setWorkers] = useState([emptyWorker()]);
    const [copiedFrom, setCopiedFrom] = useState(null); // names filled in from an earlier day
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const [msg, setMsg] = useState(null); // { ok, text }

    const load = useCallback(async () => {
        setLoading(true);
        setMsg(null);
        try {
            const [kuliya, saved] = await Promise.all([
                api.get('/sales/todays-kuliya'),
                api.get('/kuliya-workers').catch((err) => ({ error: err })),
            ]);
            setTotal(num(kuliya.data?.total));
            setRecordCount(kuliya.data?.record_count || 0);
            if (saved.error) {
                setMsg({ ok: false, text: apiError(saved.error) });
            } else {
                setDate(saved.data.date || '');
                const list = (saved.data.workers || []).map((w) => ({ name: w.name, salary: String(w.salary) }));
                setWorkers(list.length ? list : [emptyWorker()]);
                setCopiedFrom(saved.data.copied_from || null);
            }
            setDirty(false);
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { if (isOpen) load(); }, [isOpen, load]);

    const named = workers.filter((w) => w.name.trim());
    const count = named.length;
    const perPerson = count > 0 ? total / count : 0;
    const paidOut = named.reduce((s, w) => s + num(w.salary), 0);
    const left = round2(total - paidOut);

    const change = (i, key, value) => {
        setWorkers((list) => list.map((w, n) => (n === i ? { ...w, [key]: value } : w)));
        setDirty(true);
        setMsg(null);
    };
    const addWorker = () => { setWorkers((list) => [...list, emptyWorker()]); setDirty(true); };
    const removeWorker = (i) => {
        setWorkers((list) => (list.length > 1 ? list.filter((_, n) => n !== i) : [emptyWorker()]));
        setDirty(true);
    };
    // Give every named worker an equal share of today's bag cost
    const shareEqually = () => {
        if (count === 0) return;
        const share = round2(total / count);
        setWorkers((list) => list.map((w) => (w.name.trim() ? { ...w, salary: String(share) } : w)));
        setDirty(true);
    };

    const save = async () => {
        if (saving) return;
        const rows = workers.filter((w) => w.name.trim() || w.salary !== '');
        setSaving(true);
        setMsg(null);
        try {
            const { data } = await api.put('/kuliya-workers', {
                date: date || undefined,
                workers: rows.map((w) => ({ name: w.name.trim(), salary: w.salary === '' ? '' : num(w.salary) })),
            });
            const list = (data.workers || []).map((w) => ({ name: w.name, salary: String(w.salary) }));
            setWorkers(list.length ? list : [emptyWorker()]);
            setCopiedFrom(null);
            setDirty(false);
            setMsg({ ok: true, text: tr('Workers saved.', 'සේවකයින් සුරකින ලදී.') });
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setSaving(false);
        }
    };

    const handleClose = () => {
        if (dirty && !window.confirm(tr('The workers are not saved. Close anyway?', 'සේවකයින් සුරැකී නැත. කෙසේ හෝ වසන්නද?'))) return;
        onClose();
    };

    const print = () => {
        const rows = named.map((w, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(w.name)}</td><td class="r">${money(w.salary)}</td></tr>`).join('');
        printHtml(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Today's Bag Cost - ${billDate(date || undefined)}</title>
<style>
  body { font-family: Arial, sans-serif; padding: 24px; color: #000; }
  .box { max-width: 480px; margin: 0 auto; text-align: center; }
  h1 { font-size: 22px; margin: 0 0 4px; } .date { color: #444; margin-bottom: 14px; }
  .amount { font-size: 36px; font-weight: bold; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; text-align: left; }
  th, td { border: 1px solid #000; padding: 6px 8px; } th { background: #eee; } .r { text-align: right; }
  tfoot td { font-weight: bold; } .small { font-size: 12px; color: #444; margin-top: 12px; }
</style></head><body><div class="box">
  <h1>${tr("Today's Bag Cost", 'අද දින මලු වියදම')}</h1>
  <div class="date">${billDate(date || undefined)}</div>
  <div class="amount">${tr('Rs.', 'රු.')} ${money(total)}</div>
  <div>${tr('Total Bag Cost', 'මුළු මලු වියදම')} · ${tr('Transactions', 'ගනුදෙනු')}: ${recordCount}</div>
  ${count ? `<table><thead><tr><th>#</th><th>${tr('Worker', 'සේවකයා')}</th><th class="r">${tr('Salary (Rs.)', 'වැටුප (රු.)')}</th></tr></thead>
  <tbody>${rows}</tbody>
  <tfoot><tr><td colspan="2">${tr('Paid out', 'ගෙවූ')}</td><td class="r">${money(paidOut)}</td></tr>
  <tr><td colspan="2">${tr('Left', 'ඉතිරි')}</td><td class="r">${money(left)}</td></tr></tfoot></table>
  <div class="small">${tr('Equal share', 'සමාන කොටස')}: ${tr('Rs.', 'රු.')} ${money(perPerson)} × ${count}</div>` : ''}
</div></body></html>`);
    };

    if (!isOpen) return null;

    const input = { fontWeight: 'bold' };
    return (
        <div className="modal show d-block" tabIndex="-1" role="dialog" aria-modal="true" aria-labelledby="bag-cost-title" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1050 }}>
            <div className="modal-dialog modal-dialog-scrollable" role="document" style={{ marginTop: '70px', maxWidth: '560px' }}>
                <div className="modal-content">
                    <div className="modal-header" style={{ backgroundColor: 'var(--jd-bar)', color: 'white', padding: '15px' }}>
                        <h5 className="modal-title" id="bag-cost-title" style={{ fontWeight: 'bold' }}>
                            <i className="material-icons align-middle me-2" style={{ fontSize: '24px' }}>account_balance_wallet</i>
                            {tr("Today's Bag Cost", 'අද දින මලු වියදම')}
                        </h5>
                        <button type="button" className="btn-close btn-close-white" onClick={handleClose} aria-label={tr('Close', 'වසන්න')}></button>
                    </div>

                    <div className="modal-body" style={{ padding: '24px' }}>
                        {loading ? (
                            <div className="text-center py-4">
                                <div className="spinner-border text-success" role="status"><span className="visually-hidden">Loading...</span></div>
                                <p className="mt-3">{tr('Loading...', 'පූරණය වෙමින්...')}</p>
                            </div>
                        ) : (
                            <>
                                <div className="text-center mb-3">
                                    <div className="text-muted small">
                                        <i className="material-icons align-middle me-1" style={{ fontSize: '16px' }}>calendar_today</i>
                                        {billDate(date || undefined)}
                                    </div>
                                    <div className="fw-bold text-success" style={{ fontSize: '42px', lineHeight: 1.2 }}>{tr('Rs.', 'රු.')} {money(total)}</div>
                                    <div className="text-muted small">
                                        {tr('Total Bag Cost', 'මුළු මලු වියදම')} · {tr('Transactions', 'ගනුදෙනු')}: {recordCount}
                                    </div>
                                </div>

                                <div className="d-flex justify-content-between align-items-end mb-2">
                                    <h6 className="fw-bold mb-0">👥 {tr('Workers', 'සේවකයින්')} ({count})</h6>
                                    <button type="button" className="btn btn-sm btn-outline-success fw-bold" disabled={count === 0 || total <= 0} onClick={shareEqually}
                                        title={tr("Give every worker an equal share of today's bag cost", 'සෑම සේවකයෙකුටම සමාන කොටසක් දෙන්න')}>
                                        {tr('Share equally', 'සමානව බෙදන්න')}
                                    </button>
                                </div>
                                {copiedFrom && (
                                    <div className="small text-muted mb-2">
                                        {tr(`Names from ${billDate(copiedFrom)} filled in: change them if needed and press Save.`, `${billDate(copiedFrom)} නම් පුරවා ඇත: අවශ්‍ය නම් වෙනස් කර සුරකින්න.`)}
                                    </div>
                                )}
                                <table className="table table-sm align-middle mb-2">
                                    <thead><tr>
                                        <th style={{ width: 36 }}>#</th>
                                        <th>{tr('Name', 'නම')}</th>
                                        <th className="text-end" style={{ width: 150 }}>{tr('Salary (Rs.)', 'වැටුප (රු.)')}</th>
                                        <th style={{ width: 40 }}></th>
                                    </tr></thead>
                                    <tbody>
                                        {workers.map((w, i) => (
                                            <tr key={i}>
                                                <td className="text-muted">{i + 1}</td>
                                                <td>
                                                    <input className="form-control form-control-sm" style={input} maxLength={100} autoComplete="off" value={w.name}
                                                        placeholder={tr('Worker name', 'සේවකයාගේ නම')} aria-label={`${tr('Worker name', 'සේවකයාගේ නම')} ${i + 1}`}
                                                        onChange={(e) => change(i, 'name', e.target.value)} />
                                                </td>
                                                <td>
                                                    <input type="number" min="0" step="0.01" className="form-control form-control-sm text-end" style={input} value={w.salary}
                                                        placeholder="0.00" aria-label={`${tr('Salary', 'වැටුප')} ${i + 1}`}
                                                        onChange={(e) => change(i, 'salary', e.target.value)}
                                                        onKeyDown={(e) => { if (e.key === 'Enter' && i === workers.length - 1) { e.preventDefault(); addWorker(); } }} />
                                                </td>
                                                <td className="text-end">
                                                    <button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={() => removeWorker(i)}
                                                        aria-label={`${tr('Remove worker', 'සේවකයා ඉවත් කරන්න')} ${i + 1}`}>✕</button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                <button type="button" className="btn btn-sm btn-outline-secondary fw-bold mb-3" onClick={addWorker}>+ {tr('Add worker', 'සේවකයෙකු එක් කරන්න')}</button>

                                <div className="row g-2 text-center small">
                                    <div className="col-4"><div className="p-2 rounded" style={{ backgroundColor: '#e8f5e9' }}>
                                        <div className="text-muted">{tr('Equal share', 'සමාන කොටස')}</div><div className="fw-bold fs-6" style={{ color: '#b45309' }}>{money(perPerson)}</div>
                                    </div></div>
                                    <div className="col-4"><div className="p-2 rounded bg-light">
                                        <div className="text-muted">{tr('Paid out', 'ගෙවූ')}</div><div className="fw-bold fs-6">{money(paidOut)}</div>
                                    </div></div>
                                    <div className="col-4"><div className="p-2 rounded bg-light">
                                        <div className="text-muted">{tr('Left', 'ඉතිරි')}</div><div className={`fw-bold fs-6 ${left < 0 ? 'text-danger' : ''}`}>{money(left)}</div>
                                    </div></div>
                                </div>

                                {msg && <div role="alert" className={`alert alert-${msg.ok ? 'success' : 'danger'} py-2 mt-3 mb-0`}>{msg.text}</div>}
                                {recordCount === 0 && (
                                    <div className="alert alert-info text-center mt-3 mb-0 small">{tr('No transactions with bag cost today', 'අද දින මලු වියදම සහිත ගනුදෙනු නොමැත')}</div>
                                )}
                            </>
                        )}
                    </div>

                    <div className="modal-footer" style={{ justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-secondary" onClick={handleClose}>{tr('Close', 'වසන්න')}</button>
                        <button type="button" className="btn btn-primary" onClick={print} disabled={loading}>
                            <i className="material-icons align-middle me-1">print</i>{tr('Print', 'මුද්‍රණය')}
                        </button>
                        <button type="button" className="btn btn-success fw-bold" onClick={save} disabled={loading || saving}>
                            <i className="material-icons align-middle me-1">save</i>{saving ? tr('Saving...', 'සුරකිමින්...') : tr('Save', 'සුරකින්න')}
                        </button>
                        <button type="button" className="btn btn-outline-success" onClick={load} disabled={loading}>
                            <i className="material-icons align-middle me-1">refresh</i>{tr('Refresh', 'නැවත පූරණය')}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TodaysKuliyaModal;
