import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../api';
import { tr } from '../../i18n/language';

// Loans typed in by hand, with the money received for them and a Settle button.
//  - type 'customer': Master Files > Old Customer Loans: only the loans added on this page. Loans added
//    in Accounts > Customers are left out; loans saved before that was recorded wait in 'Older loans'
//  - type 'supplier': Accounts > Suppliers > Supplier Loans (also has a bill no)

const money = (v) => (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (v) => Math.round(v * 100) / 100;
// Local calendar day (toISOString would give yesterday before 5:30 am in Sri Lanka)
const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const apiError = (err) => {
    const errors = err?.response?.data?.errors;
    if (errors) return Object.values(errors).flat().join(' ');
    return err?.response?.data?.message || tr('Something went wrong. Please try again.', 'දෝෂයක් සිදු විය. නැවත උත්සාහ කරන්න.');
};
const emptyForm = () => ({ date: today(), code: '', bill_no: '', amount: '', received: '' });

const styles = `
    /* Full-width page: the global styles centre the app and shrink it to its content */
    body:has(.manual-loans) { display:block !important; }
    body:has(.manual-loans) #root, body:has(.manual-loans) .layout-main { width:100% !important; max-width:none !important; }
    .manual-loans { width:100%; max-width:1300px; margin:0 auto; text-align:left; }
    .manual-loans .ml-card { background:var(--bg-card, #175E85); border:1px solid var(--border-subtle, rgba(144,224,239,.22)); border-radius:12px; padding:16px; margin-bottom:16px; box-shadow:var(--shadow-card); color:var(--text-primary, #F2FAFD); }
    .manual-loans .table thead th { background-color:var(--bg-table-head, #114B6B) !important; color:#fff !important; white-space:nowrap; }
`;

export default function ManualLoansPage({ type }) {
    const isSupplier = type === 'supplier';
    const base = isSupplier ? '/accounts/supplier-loans' : '/accounts/customer-loans';
    const paymentBase = isSupplier ? '/accounts/supplier-loan-settlements' : '/accounts/customer-settlements';
    const title = isSupplier ? tr('Supplier Loans', 'සැපයුම්කරු ණය') : tr('Old Customer Loans', 'පැරණි පාරිභෝගික ණය');
    const codeLabel = isSupplier ? tr('Supplier Code', 'සැපයුම්කරු කේතය') : tr('Customer Code', 'පාරිභෝගික කේතය');
    const amountLabel = isSupplier ? tr('Loan Amount', 'ණය මුදල') : tr('Total', 'එකතුව');
    const receivedLabel = tr('Received Amount', 'ලැබුණු මුදල');

    const [loans, setLoans] = useState([]);
    const [codes, setCodes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [msg, setMsg] = useState(null); // { ok, text }
    const [form, setForm] = useState(emptyForm);
    const [tab, setTab] = useState('open'); // open | settled | older
    const [search, setSearch] = useState('');
    const [settle, setSettle] = useState(null); // { id, balance, amount, date, note, ask }

    const load = useCallback(async () => {
        try {
            const { data } = await api.get(base);
            setLoans(data.loans || []);
            setCodes(data.codes || []);
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
        } finally {
            setLoading(false);
        }
    }, [base]);

    useEffect(() => { load(); }, [load]);

    // Runs a save / delete, then reads the list again. Returns true when it was saved.
    const run = async (request, okText) => {
        if (saving) return false;
        setSaving(true);
        setMsg(null);
        try {
            await request();
            setMsg({ ok: true, text: okText });
            await load();
            return true;
        } catch (err) {
            setMsg({ ok: false, text: apiError(err) });
            return false;
        } finally {
            setSaving(false);
        }
    };

    const addLoan = async (e) => {
        e.preventDefault();
        const code = form.code.trim().toUpperCase();
        if (!code) { setMsg({ ok: false, text: tr('Enter the code.', 'කේතය ඇතුළත් කරන්න.') }); return; }
        if (Number(form.received || 0) > Number(form.amount)) {
            setMsg({ ok: false, text: tr('The received amount cannot be more than the loan amount.', 'ලැබුණු මුදල ණය මුදලට වඩා වැඩි විය නොහැක.') });
            return;
        }
        const payload = { loan_date: form.date, amount: Number(form.amount), received_amount: Number(form.received || 0) };
        if (isSupplier) Object.assign(payload, { supplier_code: code, bill_no: form.bill_no.trim() || null });
        else Object.assign(payload, { customer_code: code, source: 'page' });
        const saved = await run(() => api.post(base, payload), tr(`Loan added for ${code}.`, `${code} සඳහා ණය එක් කරන ලදී.`));
        if (saved) setForm((f) => ({ ...emptyForm(), date: f.date })); // same date for the next old loan
    };

    const openSettle = (l) => {
        setMsg(null);
        setSettle({ id: l.id, balance: l.balance, amount: String(l.balance), date: today(), note: '', ask: false });
    };

    // Full balance = settled. Less than the balance: ask whether to settle fully or keep the rest as a loan.
    const saveSettle = async (e, mode = null) => {
        e?.preventDefault();
        const amount = round2(Number(settle.amount));
        if (!(amount > 0)) { setMsg({ ok: false, text: tr('Enter the amount received.', 'ලැබුණු මුදල ඇතුළත් කරන්න.') }); return; }
        if (amount > settle.balance) {
            setMsg({ ok: false, text: tr(`The balance is only Rs. ${money(settle.balance)}.`, `ශේෂය රු. ${money(settle.balance)} පමණි.`) });
            return;
        }
        const full = amount >= settle.balance;
        if (!full && !mode) { setSettle((s) => ({ ...s, ask: true })); return; }
        const closes = full || mode === 'full';
        const saved = await run(
            () => api.post(`${base}/${settle.id}/settlements`, {
                amount, received_date: settle.date, note: settle.note.trim() || null, closes_loan: closes,
            }),
            closes ? tr('Loan settled.', 'ණය පියවා ඇත.') : tr('Part payment saved.', 'කොටස් ගෙවීම සුරකින ලදී.')
        );
        if (saved) setSettle(null);
    };

    const deleteLoan = async (l) => {
        if (!window.confirm(tr(`Delete the loan of ${l.code} (Rs. ${money(l.amount)}) and its payments?`, `${l.code} ගේ ණය (රු. ${money(l.amount)}) සහ එහි ගෙවීම් මකන්නද?`))) return;
        if (await run(() => api.delete(`${base}/${l.id}`), tr('Loan deleted.', 'ණය මකා දමන ලදී.'))) setSettle(null);
    };

    const deletePayment = async (p) => {
        if (!window.confirm(tr(`Remove the payment of Rs. ${money(p.amount)}?`, `රු. ${money(p.amount)} ගෙවීම ඉවත් කරන්නද?`))) return;
        // The balance changes, so an open Settle form would show the old one
        if (await run(() => api.delete(`${paymentBase}/${p.id}`), tr('Payment removed.', 'ගෙවීම ඉවත් කරන ලදී.'))) setSettle(null);
    };

    const mine = useMemo(() => (isSupplier ? loans : loans.filter((l) => l.source === 'page')), [loans, isSupplier]);
    const older = useMemo(() => (isSupplier ? [] : loans.filter((l) => !l.source)), [loans, isSupplier]);
    const view = tab === 'older' && older.length === 0 ? 'open' : tab; // all sorted: back to the loans
    const openCount = mine.filter((l) => !l.settled).length;
    const setSource = (list, source, okText) => run(() => api.put(`${base}/source`, { ids: list.map((l) => l.id), source }), okText);
    const hideOlder = () => {
        if (!window.confirm(tr(`Hide these ${older.length} older loans from this page? They stay in Accounts > Customers.`, `මෙම පැරණි ණය ${older.length} මෙම පිටුවෙන් සඟවන්නද? ඒවා ගිණුම් > පාරිභෝගිකයන් හි පවතී.`))) return;
        setSource(older, 'accounts', tr('Hidden from this page. They are still in Accounts > Customers.', 'මෙම පිටුවෙන් සඟවන ලදී. ඒවා ගිණුම් > පාරිභෝගිකයන් හි ඇත.'));
    };
    const shown = useMemo(() => {
        const q = search.trim().toUpperCase();
        return (view === 'older' ? older : mine.filter((l) => (view === 'settled') === l.settled))
            .filter((l) => !q || [l.code, l.name, l.bill_no].some((v) => String(v ?? '').toUpperCase().includes(q)));
    }, [mine, older, view, search]);
    const total = (key) => shown.reduce((s, l) => s + l[key], 0);
    const columns = isSupplier ? 8 : 7;
    const field = (key) => ({ value: form[key], onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })) });

    return (
        <div className="manual-loans">
            <style>{styles}</style>
            <div className="ml-card">
                <h3 className="fw-bold mb-3">{title}</h3>
                <form className="row g-2 align-items-end" onSubmit={addLoan}>
                    <div className="col-6 col-md">
                        <label className="form-label fw-bold mb-1" htmlFor="ml-date">{tr('Date', 'දිනය')}</label>
                        <input id="ml-date" type="date" className="form-control" required {...field('date')} />
                    </div>
                    <div className="col-6 col-md">
                        <label className="form-label fw-bold mb-1" htmlFor="ml-code">{codeLabel}</label>
                        <input id="ml-code" className="form-control text-uppercase" list="ml-codes" autoComplete="off" maxLength={50} required {...field('code')} />
                        <datalist id="ml-codes">
                            {codes.map((c) => <option key={c.code} value={c.code}>{c.name || ''}</option>)}
                        </datalist>
                    </div>
                    {isSupplier && (
                        <div className="col-6 col-md">
                            <label className="form-label fw-bold mb-1" htmlFor="ml-bill">{tr('Bill No', 'බිල් අංකය')}</label>
                            <input id="ml-bill" className="form-control" maxLength={50} {...field('bill_no')} />
                        </div>
                    )}
                    <div className="col-6 col-md">
                        <label className="form-label fw-bold mb-1" htmlFor="ml-amount">{amountLabel}</label>
                        <input id="ml-amount" type="number" step="0.01" min="0.01" className="form-control text-end" required {...field('amount')} />
                    </div>
                    <div className="col-6 col-md">
                        <label className="form-label fw-bold mb-1" htmlFor="ml-received">{receivedLabel}</label>
                        <input id="ml-received" type="number" step="0.01" min="0" placeholder="0.00" className="form-control text-end" {...field('received')} />
                    </div>
                    <div className="col-6 col-md-auto">
                        <button type="submit" className="btn btn-success fw-bold w-100" disabled={saving}>+ {tr('Add Loan', 'ණය එක් කරන්න')}</button>
                    </div>
                </form>
            </div>

            {msg && <div role="alert" className={`alert alert-${msg.ok ? 'success' : 'danger'} py-2`}>{msg.text}</div>}

            <div className="ml-card">
                <div className="d-flex flex-wrap gap-2 mb-3">
                    <button type="button" className={`btn fw-bold ${view === 'open' ? 'btn-danger' : 'btn-outline-danger'}`} onClick={() => { setTab('open'); setSettle(null); }}>
                        {tr('To settle', 'පියවීමට ඇති')} ({openCount})
                    </button>
                    <button type="button" className={`btn fw-bold ${view === 'settled' ? 'btn-success' : 'btn-outline-success'}`} onClick={() => { setTab('settled'); setSettle(null); }}>
                        {tr('Settled', 'පියවූ')} ({mine.length - openCount})
                    </button>
                    {older.length > 0 && (
                        <button type="button" className={`btn fw-bold ${view === 'older' ? 'btn-secondary' : 'btn-outline-secondary'}`} onClick={() => { setTab('older'); setSettle(null); }}>
                            {tr('Older loans', 'පැරණි ණය')} ({older.length})
                        </button>
                    )}
                    <input type="search" name="loan-search" autoComplete="off" className="form-control ms-md-auto" style={{ maxWidth: 320 }} value={search} onChange={(e) => setSearch(e.target.value)}
                        aria-label={tr('Search', 'සොයන්න')} placeholder={tr('Search code, name or bill no...', 'කේතය, නම හෝ බිල් අංකය සොයන්න...')} />
                </div>

                {view === 'older' && (
                    <div className="d-flex flex-wrap align-items-center gap-3 mb-3">
                        <div style={{ flex: '1 1 300px' }}>
                            {tr('It was not recorded where these loans were added. Press "Added here" on the ones you added on this page, then hide the rest.',
                                'මෙම ණය එක් කළේ කොහේදැයි සටහන් වී නැත. මෙම පිටුවෙන් එක් කළ ඒවාට "මෙහි එක් කළ" ඔබා, ඉතිරිය සඟවන්න.')}
                        </div>
                        <button type="button" className="btn btn-sm btn-warning fw-bold" disabled={saving} onClick={hideOlder}>{tr('Hide the rest', 'ඉතිරිය සඟවන්න')} ({older.length})</button>
                    </div>
                )}

                <div className="table-responsive">
                    <table className="table table-sm table-bordered align-middle mb-0">
                        <thead><tr>
                            <th>{tr('Date', 'දිනය')}</th>
                            <th>{codeLabel}</th>
                            {isSupplier && <th>{tr('Bill No', 'බිල් අංකය')}</th>}
                            <th className="text-end">{amountLabel}</th>
                            <th className="text-end">{tr('Received', 'ලැබුණු')}</th>
                            <th className="text-end">{tr('Balance', 'ශේෂය')}</th>
                            <th>{tr('Status', 'තත්ත්වය')}</th>
                            <th></th>
                        </tr></thead>
                        <tbody>
                            {(loading || shown.length === 0) && (
                                <tr><td colSpan={columns} className="text-center text-muted py-4">
                                    {loading ? tr('Loading...', 'පූරණය වෙමින්...') : tr('No loans here.', 'ණය නොමැත.')}
                                </td></tr>
                            )}
                            {shown.map((l) => (
                                <React.Fragment key={l.id}>
                                    <tr>
                                        <td className="text-nowrap">{l.date}</td>
                                        <td><b>{l.code}</b>{l.name && l.name.toUpperCase() !== l.code && <span className="text-muted ms-2">{l.name}</span>}</td>
                                        {isSupplier && <td>{l.bill_no || '—'}</td>}
                                        <td className="text-end">{money(l.amount)}</td>
                                        <td className="text-end text-success">{money(l.received)}</td>
                                        <td className={`text-end fw-bold ${l.settled ? 'text-success' : 'text-danger'}`}>{money(l.balance)}</td>
                                        <td>
                                            {l.settled
                                                ? <span className="badge bg-success">{tr('Settled', 'පියවූ')}{l.short > 0 ? ` (${tr('short', 'අඩු')} ${money(l.short)})` : ''}</span>
                                                : l.received > 0
                                                    ? <span className="badge bg-warning text-dark">{tr('Part paid', 'කොටසක් ගෙවූ')}</span>
                                                    : <span className="badge bg-danger">{tr('Not paid', 'ගෙවා නැත')}</span>}
                                        </td>
                                        <td className="text-end text-nowrap">
                                            {view === 'older' && (
                                                <button type="button" className="btn btn-sm btn-success fw-bold" disabled={saving}
                                                    onClick={() => setSource([l], 'page', tr(`Loan of ${l.code} moved to this page.`, `${l.code} ගේ ණය මෙම පිටුවට ගෙන එන ලදී.`))}>
                                                    {tr('Added here', 'මෙහි එක් කළ')}
                                                </button>
                                            )}
                                            {view !== 'older' && !l.settled && (
                                                <button type="button" className="btn btn-sm btn-success fw-bold" disabled={saving} onClick={() => openSettle(l)}>
                                                    {tr('Settle', 'පියවන්න')}
                                                </button>
                                            )}
                                            {view !== 'older' && (
                                                <button type="button" className="btn btn-sm btn-outline-danger ms-2" disabled={saving} onClick={() => deleteLoan(l)}>
                                                    {tr('Delete', 'මකන්න')}
                                                </button>
                                            )}
                                        </td>
                                    </tr>

                                    {settle?.id === l.id && (
                                        <tr><td colSpan={columns} style={{ background: '#e8f5e9' }}>
                                            <form className="d-flex flex-wrap align-items-end gap-2" onSubmit={saveSettle}>
                                                <div>
                                                    <label className="small fw-bold d-block" htmlFor="ml-s-date">{tr('Received date', 'ලැබුණු දිනය')}</label>
                                                    <input id="ml-s-date" type="date" className="form-control form-control-sm" required value={settle.date}
                                                        onChange={(e) => setSettle((s) => ({ ...s, date: e.target.value }))} />
                                                </div>
                                                <div>
                                                    <label className="small fw-bold d-block" htmlFor="ml-s-amount">{receivedLabel}</label>
                                                    <input id="ml-s-amount" type="number" step="0.01" min="0.01" autoFocus required className="form-control form-control-sm text-end"
                                                        value={settle.amount} onChange={(e) => setSettle((s) => ({ ...s, amount: e.target.value, ask: false }))} />
                                                </div>
                                                <div style={{ flex: '1 1 160px' }}>
                                                    <label className="small fw-bold d-block" htmlFor="ml-s-note">{tr('Note', 'සටහන')}</label>
                                                    <input id="ml-s-note" className="form-control form-control-sm" maxLength={255} value={settle.note}
                                                        placeholder={tr('Optional (cash / cheque no)', 'විකල්ප (මුදල් / චෙක් අංකය)')}
                                                        onChange={(e) => setSettle((s) => ({ ...s, note: e.target.value }))} />
                                                </div>
                                                {!settle.ask && <button type="submit" className="btn btn-sm btn-success fw-bold" disabled={saving}>{tr('Save', 'සුරකින්න')}</button>}
                                                <button type="button" className="btn btn-sm btn-secondary" onClick={() => setSettle(null)}>{tr('Cancel', 'අවලංගු')}</button>
                                                {settle.ask && (
                                                    <div className="w-100 p-2 rounded border border-warning" style={{ background: '#fffbeb' }}>
                                                        <div className="fw-bold mb-2">
                                                            {tr(`Rs. ${money(settle.amount)} is less than the balance Rs. ${money(settle.balance)}.`, `රු. ${money(settle.amount)} ශේෂය රු. ${money(settle.balance)} ට වඩා අඩුයි.`)}
                                                        </div>
                                                        <button type="button" className="btn btn-sm btn-warning fw-bold me-2" disabled={saving} onClick={() => saveSettle(null, 'partial')}>
                                                            {tr('Part payment (keep the rest as a loan)', 'කොටස් ගෙවීම (ඉතිරිය ණය ලෙස තබන්න)')}
                                                        </button>
                                                        <button type="button" className="btn btn-sm btn-success fw-bold" disabled={saving} onClick={() => saveSettle(null, 'full')}>
                                                            {tr('Fully settle with this amount', 'මෙම මුදලින් සම්පූර්ණයෙන් පියවන්න')}
                                                        </button>
                                                    </div>
                                                )}
                                            </form>
                                        </td></tr>
                                    )}

                                    {l.payments.map((p) => (
                                        <tr key={`p-${p.id}`} className="small">
                                            <td colSpan={isSupplier ? 4 : 3} className="ps-4 text-muted" style={{ background: '#f9fbe7' }}>
                                                ↳ {tr('Received on', 'ලැබුණු දිනය')} {p.date}{p.note ? ` · ${p.note}` : ''}
                                            </td>
                                            <td className="text-end text-success" style={{ background: '#f9fbe7' }}>{money(p.amount)}</td>
                                            <td colSpan={3} className="text-end" style={{ background: '#f9fbe7' }}>
                                                <button type="button" className="btn btn-sm btn-link text-danger p-0" disabled={saving} onClick={() => deletePayment(p)}>
                                                    {tr('Remove payment', 'ගෙවීම ඉවත් කරන්න')}
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </React.Fragment>
                            ))}
                        </tbody>
                        {shown.length > 0 && (
                            <tfoot><tr className="table-secondary fw-bold">
                                <td colSpan={isSupplier ? 3 : 2} className="text-end">{tr('Total', 'එකතුව')}</td>
                                <td className="text-end">{money(total('amount'))}</td>
                                <td className="text-end">{money(total('received'))}</td>
                                <td className="text-end">{money(total('balance'))}</td>
                                <td colSpan={2}></td>
                            </tr></tfoot>
                        )}
                    </table>
                </div>
            </div>
        </div>
    );
}
