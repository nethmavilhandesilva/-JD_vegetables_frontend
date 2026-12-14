import React, { useState } from 'react';
import api from '../../api';
import { tr } from '../../i18n/language';
import SettleForm from './SettleForm';
import { downloadSupplierBillsPdf } from '../../utils/supplierBillPdf';

// Accounts > Suppliers > one supplier: the bills still to pay and the settled ones, settled one by
// one or all together (same method as the customer bills).
//  - detail: GET /accounts/suppliers/{code}; tab: 'credit' (to pay) | 'received' (settled)
//  - settleAll: open the "Settle total" form at once
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const money = (v) => num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kg = (v) => num(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
const day = (v) => (v ? String(v).slice(0, 10) : '—');
const today = () => new Date().toLocaleDateString('en-CA');
const TOTAL = '__total__';
const COLUMNS = 12;

const apiError = (err, fallback) => {
    const errors = err?.response?.data?.errors;
    return errors ? Object.values(errors).flat().join(' ') : err?.response?.data?.message || fallback;
};

export default function SupplierBillsPage({ code, detail, tab, setTab, settleAll, reload, onEditLine }) {
    const bills = detail.bills || [];
    const open = bills.filter(b => !b.settled);
    const settled = bills.filter(b => b.settled);
    const shown = tab === 'received' ? settled : open;
    const unused = num(detail.available_credit);
    const sum = (list, key) => list.reduce((s, b) => s + num(b[key]), 0);
    // Only printed bills can be settled (a bill gets its number when it is printed)
    const payable = open.filter(b => b.bill_no);
    const payableTotal = Math.round(sum(payable, 'balance') * 100) / 100;

    const [openBills, setOpenBills] = useState({});
    const [settling, setSettling] = useState(settleAll && payableTotal > 0 ? TOTAL : null); // bill no or TOTAL
    const [paidForm, setPaidForm] = useState(null); // paid amount without a bill: { amount, date, note }
    const [balanceEdit, setBalanceEdit] = useState(null); // { bill_no, value }
    const [msg, setMsg] = useState(null); // { ok, text }
    const [busy, setBusy] = useState(false);
    const error = (text) => setMsg({ ok: false, text });
    const [pdf, setPdf] = useState(null); // PDF being made: { key: bill no | 'unprinted' | TOTAL, done, all }

    const downloadPdf = async (list, key) => {
        if (pdf || !list.length) return;
        setMsg(null);
        setPdf({ key, done: 0, all: list.length });
        const name = key === TOTAL ? `Supplier_${code}_${tab === 'received' ? 'settled' : 'to_pay'}_${today()}`
            : `Supplier_${code}_${list[0].bill_no ? `Bill_${list[0].bill_no}` : `not_printed_${today()}`}`;
        try {
            await downloadSupplierBillsPdf(
                list.map(b => ({ code, billNo: b.bill_no, date: b.date, advance: b.advance, hire: b.hire, rows: b.lines || [] })),
                name, (done) => setPdf(p => ({ ...p, done })),
            );
        } catch {
            error(tr('Could not make the PDF. Please try again.', 'PDF ගොනුව සෑදීමට නොහැකි විය. නැවත උත්සාහ කරන්න.'));
        } finally {
            setPdf(null);
        }
    };

    // Run one change, then read the supplier again
    const run = async (request, done, failed) => {
        if (busy) return;
        setBusy(true);
        setMsg(null);
        try {
            await request();
            setSettling(null);
            setPaidForm(null);
            setBalanceEdit(null);
            setMsg({ ok: true, text: done });
            // Saved: a failed refresh must not look like a failed payment
            await reload().catch(() => setMsg({ ok: true, text: `${done} ${tr('Go back and open the supplier again to see it.', 'එය බැලීමට ආපසු ගොස් සැපයුම්කරු නැවත විවෘත කරන්න.')}` }));
        } catch (err) {
            error(apiError(err, failed));
        } finally {
            setBusy(false);
        }
    };
    const post = (body) => api.post(`/accounts/suppliers/${encodeURIComponent(code)}/settlements`, body);
    const couldNotSave = () => tr('Could not save the payment.', 'ගෙවීම සුරැකීමට නොහැකි විය.');

    const settle = (p, billNo = null) => run(() => post({
        scope: billNo ? 'bill' : 'total', bill_no: billNo, amount: p.amount, credit_used: p.credit_used,
        paid_date: p.date, note: p.note, closes_bill: p.closes, ...(p.adjustment ? { adjustment: p.adjustment } : {}),
    }), !p.full ? tr('Part payment saved.', 'කොටස් ගෙවීම සුරකින ලදී.')
        : billNo ? tr(`Bill ${billNo} settled.`, `බිල් ${billNo} පියවා ඇත.`)
            : tr('All printed bills settled.', 'මුද්‍රිත සියලුම බිල්පත් පියවා ඇත.'), couldNotSave());

    const savePaid = (e) => {
        e.preventDefault();
        const amount = Number(paidForm.amount);
        if (!(amount > 0)) { error(tr('Enter the amount paid.', 'ගෙවූ මුදල ඇතුළත් කරන්න.')); return; }
        run(() => post({ scope: 'none', amount, paid_date: paidForm.date, note: paidForm.note.trim() || null }),
            tr('Paid amount saved. It is used first when you settle a bill.', 'ගෙවූ මුදල සුරකින ලදී. බිල්පතක් පියවන විට එය මුලින්ම භාවිත වේ.'), couldNotSave());
    };
    const saveBalance = (b) => {
        const wanted = balanceEdit.value === '' ? NaN : Number(balanceEdit.value);
        if (!Number.isFinite(wanted) || wanted < 0) { error(tr('Enter the balance left (0 or more).', 'ඉතිරි ශේෂය ඇතුළත් කරන්න (0 හෝ වැඩි).')); return; }
        const adjustment = Math.round((num(b.balance) - wanted) * 100) / 100;
        if (!adjustment) { setBalanceEdit(null); return; }
        run(() => post({ scope: 'bill', bill_no: b.bill_no, amount: 0, adjustment, paid_date: today(), closes_bill: wanted < 0.01 }),
            tr(`Balance changed to Rs. ${money(wanted)}.`, `ශේෂය රු. ${money(wanted)} ලෙස වෙනස් කරන ලදී.`), tr('Could not change the balance.', 'ශේෂය වෙනස් කිරීමට නොහැකි විය.'));
    };
    const removePayment = (x) => {
        const together = x.batch ? new Set(bills.flatMap(b => b.settlements || []).filter(y => y.batch === x.batch).map(y => y.bill_no)).size : 1;
        const question = together > 1
            ? tr(`This payment settled ${together} bills together. Remove it from all of them?`, `මෙම ගෙවීමෙන් බිල්පත් ${together} ක් එකට පියවා ඇත. ඒ සියල්ලෙන් ඉවත් කරන්නද?`)
            : num(x.amount) !== 0 ? tr(`Remove the payment of Rs. ${money(x.amount)}?`, `රු. ${money(x.amount)} ගෙවීම ඉවත් කරන්නද?`)
                : tr('Remove this balance change?', 'මෙම ශේෂ වෙනස ඉවත් කරන්නද?');
        if (!window.confirm(question)) return;
        run(() => api.delete(`/accounts/supplier-settlements/${x.id}`), tr('Payment removed.', 'ගෙවීම ඉවත් කරන ලදී.'), tr('Could not remove the payment.', 'ගෙවීම ඉවත් කළ නොහැක.'));
    };

    const tile = (label, value, color = '') => (
        <div className="text-end"><div className="small text-muted">{label}</div><div className={`fw-bold fs-5 ${color}`}>{value}</div></div>
    );
    const settleForm = (props) => <SettleForm side="supplier" available={unused} busy={busy} onError={error} onCancel={() => setSettling(null)} {...props} />;

    return (
        <>
            <div className="bg-white rounded p-3 mb-3 d-flex flex-wrap align-items-center gap-4">
                <div><div className="small text-muted">{tr('Supplier Code', 'සැපයුම්කරු කේතය')}</div><div className="fw-bold fs-5">{code}</div></div>
                {detail.supplier?.name && detail.supplier.name.toUpperCase() !== String(code).toUpperCase() && (
                    <div><div className="small text-muted">{tr('Name', 'නම')}</div><div className="fw-bold fs-5">{detail.supplier.name}</div></div>
                )}
                <div className="btn-group" role="group">
                    <button type="button" className={`btn btn-sm fw-bold ${tab === 'credit' ? 'btn-danger' : 'btn-outline-danger'}`} onClick={() => setTab('credit')}>
                        {tr('To pay', 'ගෙවිය යුතු')} ({open.length})
                    </button>
                    <button type="button" className={`btn btn-sm fw-bold ${tab === 'received' ? 'btn-success' : 'btn-outline-success'}`} onClick={() => setTab('received')}>
                        {tr('Settled', 'පියවූ')} ({settled.length})
                    </button>
                </div>
                <div className="ms-auto d-flex flex-wrap gap-4">
                    {tile(tr('Bills total', 'බිල් එකතුව'), money(sum(shown, 'total')))}
                    {tile(tr('Bag Cost', 'මලු වියදම'), `+${money(sum(shown, 'bag_cost'))}`, 'text-success')}
                    {tile(tr('Advance + Hire', 'අත්තිකාරම් + කුලී'), `-${money(sum(shown, 'advance') + sum(shown, 'hire'))}`, 'text-danger')}
                    {tile(tr('Net Total', 'ශුද්ධ එකතුව'), `Rs. ${money(sum(shown, 'net'))}`)}
                </div>
            </div>
            <div className="bg-white rounded p-3 mb-3 d-flex flex-wrap align-items-center gap-4">
                {tile(tr('Open balance', 'ගෙවිය යුතු ශේෂය'), `Rs. ${money(sum(open, 'balance'))}`, 'text-danger')}
                {tile(tr('Paid amount (not used yet)', 'ගෙවූ මුදල (තවම භාවිත නොකළ)'), `Rs. ${money(unused)}`, 'text-success')}
                {tile(tr('Still to pay', 'තවම ගෙවිය යුතු'), `Rs. ${money(Math.max(0, sum(open, 'balance') - unused))}`, 'text-danger')}
                <div className="ms-auto d-flex flex-wrap gap-2">
                    <button type="button" className="btn btn-sm btn-outline-primary fw-bold" disabled={!!pdf || shown.length === 0} onClick={() => downloadPdf(shown, TOTAL)}
                        title={tr('Download all the bills in this list as one PDF', 'මෙම ලැයිස්තුවේ සියලුම බිල්පත් එක් PDF ගොනුවක් ලෙස බාගන්න')}>
                        {pdf?.key === TOTAL ? `${tr('Making PDF', 'PDF සාදමින්')} ${pdf.done} / ${pdf.all}` : `⬇ ${tr('Download bills PDF', 'බිල්පත් PDF බාගන්න')} (${shown.length})`}
                    </button>
                    <button type="button" className="btn btn-sm btn-success fw-bold" disabled={payableTotal <= 0} onClick={() => { setMsg(null); setTab('credit'); setSettling(TOTAL); }}
                        title={payableTotal <= 0 ? tr('There are no printed bills to settle', 'පියවීමට මුද්‍රිත බිල්පත් නැත') : undefined}>
                        {tr('Settle total', 'මුළු එකතුව පියවන්න')}
                    </button>
                    <button type="button" className="btn btn-sm btn-outline-success fw-bold" onClick={() => { setMsg(null); setPaidForm({ amount: '', date: today(), note: '' }); }}>
                        + {tr('Enter paid amount', 'ගෙවූ මුදල ඇතුළත් කරන්න')}
                    </button>
                </div>
            </div>

            {settling === TOTAL && (
                <div className="p-2 mb-3 rounded" style={{ background: '#e8f5e9' }}>
                    <div className="fw-bold">{tr(`Settle ${payable.length} printed bill(s) together`, `මුද්‍රිත බිල්පත් ${payable.length} ක් එකට පියවන්න`)}</div>
                    {payable.length < open.length && <div className="small">{tr('Records not printed yet are not included: print the bill first.', 'තවම මුද්‍රණය නොකළ වාර්තා ඇතුළත් නොවේ: පළමුව බිල මුද්‍රණය කරන්න.')}</div>}
                    {settleForm({ balance: payableTotal, total: true, onSave: (p) => settle(p) })}
                </div>
            )}
            {paidForm && (
                <form className="d-flex flex-wrap align-items-end gap-2 p-2 mb-3 rounded" style={{ background: '#e8f5e9' }} onSubmit={savePaid}>
                    <div>
                        <label className="small fw-bold d-block" htmlFor="paid-date">{tr('Paid date', 'ගෙවූ දිනය')}</label>
                        <input id="paid-date" type="date" className="form-control form-control-sm" required value={paidForm.date} onChange={e => setPaidForm(f => ({ ...f, date: e.target.value }))} />
                    </div>
                    <div>
                        <label className="small fw-bold d-block" htmlFor="paid-amount">{tr('Amount paid', 'ගෙවූ මුදල')}</label>
                        <input id="paid-amount" type="number" step="any" min="0" className="form-control form-control-sm" required autoFocus value={paidForm.amount} onChange={e => setPaidForm(f => ({ ...f, amount: e.target.value }))} />
                    </div>
                    <div style={{ flex: '1 1 160px' }}>
                        <label className="small fw-bold d-block" htmlFor="paid-note">{tr('Note', 'සටහන')}</label>
                        <input id="paid-note" className="form-control form-control-sm" maxLength={200} value={paidForm.note} onChange={e => setPaidForm(f => ({ ...f, note: e.target.value }))} placeholder={tr('Optional (cash / cheque no)', 'විකල්ප (මුදල් / චෙක් අංකය)')} />
                    </div>
                    <button type="submit" className="btn btn-sm btn-success fw-bold" disabled={busy}>{busy ? '...' : tr('Save', 'සුරකින්න')}</button>
                    <button type="button" className="rec-btn py-1" onClick={() => setPaidForm(null)}>{tr('Cancel', 'අවලංගු')}</button>
                    <div className="w-100 small">{tr('This amount is kept for the supplier and deducted first when you settle a bill.', 'මෙම මුදල සැපයුම්කරු සඳහා තබා බිල්පතක් පියවන විට මුලින්ම අඩු කෙරේ.')}</div>
                </form>
            )}

            {msg && <div role="alert" className={`alert alert-${msg.ok ? 'success' : 'danger'} py-2`}>{msg.text}</div>}

            {(detail.paid_amounts || []).length > 0 && (
                <div className="small mb-2">
                    <b>{tr('Paid amounts', 'ගෙවූ මුදල්')}:</b>{' '}
                    {detail.paid_amounts.map(x => (
                        <span key={x.id} className="badge bg-light text-dark border me-1">
                            {day(x.paid_date)} · Rs. {money(x.amount)}{x.note ? ` · ${x.note}` : ''}
                            <button type="button" className="btn btn-link btn-sm text-danger p-0 ms-1" style={{ fontSize: '0.75rem' }} disabled={busy} aria-label={tr('Remove this payment', 'මෙම ගෙවීම ඉවත් කරන්න')} onClick={() => removePayment(x)}>✕</button>
                        </span>
                    ))}
                </div>
            )}

            <div className="table-responsive">
                <table className="table table-sm table-bordered align-middle bg-white mb-0 supplier-bills">
                    <thead><tr>
                        <th>{tr('Date', 'දිනය')}</th>
                        <th>{tr('Bill No', 'බිල් අංකය')}</th>
                        <th className="text-end">{tr('Bags', 'මලු')}</th>
                        <th className="text-end">{tr('Weight', 'බර')}</th>
                        <th className="text-end">{tr('Total', 'එකතුව')}</th>
                        <th className="text-end">{tr('Bag Cost', 'මලු වියදම')}</th>
                        <th className="text-end">{tr('Advance', 'අත්තිකාරම්')}</th>
                        <th className="text-end">{tr('Hire', 'කුලී')}</th>
                        <th className="text-end">{tr('Net', 'ශුද්ධ')}</th>
                        <th className="text-end">{tr('Paid', 'ගෙවූ')}</th>
                        <th className="text-end">{tr('Balance', 'ශේෂය')}</th>
                        <th></th>
                    </tr></thead>
                    <tbody>
                        {shown.length === 0 && <tr><td colSpan={COLUMNS} className="text-center text-muted py-3">{tab === 'received' ? tr('No settled bills.', 'පියවූ බිල්පත් නැත.') : tr('No bills to pay.', 'ගෙවීමට බිල්පත් නැත.')}</td></tr>}
                        {shown.map(b => {
                            const key = b.bill_no || 'unprinted';
                            const isOpen = !!openBills[key];
                            const editing = balanceEdit && balanceEdit.bill_no === b.bill_no;
                            const balance = num(b.balance);
                            return (
                                <React.Fragment key={key}>
                                    <tr className="clickable" onClick={() => setOpenBills(prev => ({ ...prev, [key]: !prev[key] }))} title={tr('Click to see the lines', 'පේළි බැලීමට ක්ලික් කරන්න')}>
                                        <td className="text-nowrap">{day(b.date)}</td>
                                        <td className="fw-bold">
                                            <span className="text-nowrap">{isOpen ? '▾' : '▸'} {b.bill_no || tr('Not printed yet', 'තවම මුද්‍රණය කර නැත')}</span>
                                            {b.bill_no && !b.printed && <span className="badge bg-warning text-dark ms-2">{tr('Unprinted', 'මුද්‍රණය නොකළ')}</span>}
                                            {b.settled && <span className="badge bg-success ms-2">{tr('Settled', 'පියවා ඇත')}{num(b.short) > 0.009 ? ` (${tr('short', 'අඩු')} ${money(b.short)})` : ''}</span>}
                                            {!b.settled && num(b.paid) > 0 && <span className="badge bg-warning text-dark ms-2">{tr('Part paid', 'කොටසක් ගෙවූ')}</span>}
                                        </td>
                                        <td className="text-end">{b.packs}</td>
                                        <td className="text-end">{kg(b.weight)}</td>
                                        <td className="text-end">{money(b.total)}</td>
                                        <td className="text-end text-success">{num(b.bag_cost) ? `+${money(b.bag_cost)}` : '—'}</td>
                                        <td className="text-end text-danger">{num(b.advance) ? `-${money(b.advance)}` : '—'}</td>
                                        <td className="text-end text-danger">{num(b.hire) ? `-${money(b.hire)}` : '—'}</td>
                                        <td className="text-end fw-bold">{money(b.net)}</td>
                                        <td className="text-end text-success">{num(b.paid) ? money(b.paid) : '—'}</td>
                                        <td className={`text-end fw-bold text-nowrap ${balance > 0.009 ? 'text-danger' : 'text-success'}`} onClick={editing ? (e) => e.stopPropagation() : undefined}>
                                            {editing ? (
                                                <span className="d-inline-flex gap-1 align-items-center">
                                                    <input type="number" step="any" min="0" autoFocus className="form-control form-control-sm text-end" style={{ width: 110 }} aria-label={tr('Balance', 'ශේෂය')}
                                                        value={balanceEdit.value} disabled={busy} onChange={e => setBalanceEdit(v => ({ ...v, value: e.target.value }))}
                                                        onKeyDown={e => {
                                                            if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); saveBalance(b); }
                                                            if (e.key === 'Escape') { e.stopPropagation(); setBalanceEdit(null); }
                                                        }} />
                                                    <button type="button" className="rec-btn is-settle" disabled={busy} onClick={() => saveBalance(b)}>{tr('Save', 'සුරකින්න')}</button>
                                                    <button type="button" className="rec-btn" disabled={busy} aria-label={tr('Cancel', 'අවලංගු')} onClick={() => setBalanceEdit(null)}>✕</button>
                                                </span>
                                            ) : money(b.balance)}
                                        </td>
                                        <td className="text-nowrap" onClick={(e) => e.stopPropagation()}>
                                            <button type="button" className="rec-btn me-1" disabled={!!pdf} title={tr('Download this bill as a PDF', 'මෙම බිල PDF ලෙස බාගන්න')} onClick={() => downloadPdf([b], key)}>{pdf?.key === key ? '...' : '⬇ PDF'}</button>
                                            {b.bill_no && !b.settled && balance > 0 && (
                                                <>
                                                    <button type="button" className="rec-btn is-settle me-1" disabled={busy} onClick={() => { setMsg(null); setSettling(b.bill_no); }}>{tr('Settle', 'පියවන්න')}</button>
                                                    <button type="button" className="rec-btn" disabled={busy} title={tr('Change the balance', 'ශේෂය වෙනස් කරන්න')} onClick={() => { setMsg(null); setSettling(null); setBalanceEdit({ bill_no: b.bill_no, value: String(balance) }); }}>{tr('Edit', 'සංස්කරණය')}</button>
                                                </>
                                            )}
                                        </td>
                                    </tr>
                                    {b.bill_no && settling === b.bill_no && !b.settled && (
                                        <tr style={{ background: '#e8f5e9' }}><td colSpan={COLUMNS}>{settleForm({ balance, onSave: (p) => settle(p, b.bill_no) })}</td></tr>
                                    )}
                                    {(b.settlements || []).map(x => (
                                        <tr key={`set-${x.id}`} className="small" style={{ background: '#f9fbe7' }}>
                                            <td colSpan={9} className="ps-4 text-muted">
                                                ↳ {num(x.amount) !== 0 ? tr('Paid on', 'ගෙවූ දිනය') : num(x.adjustment) !== 0 ? tr('Balance changed on', 'ශේෂය වෙනස් කළ දිනය') : tr('Closed on', 'වසා දැමූ දිනය')} {day(x.paid_date)}
                                                {num(x.adjustment) !== 0 ? ` · ${tr('balance', 'ශේෂය')} ${num(x.adjustment) > 0 ? '−' : '+'}${money(Math.abs(num(x.adjustment)))}` : ''}
                                                {x.from_credit ? ` · ${tr('from paid amount', 'ගෙවූ මුදලෙන්')}` : ''}
                                                {x.batch && !x.from_credit ? ` · ${tr('part of one payment', 'එක් ගෙවීමක කොටසක්')}` : ''}
                                                {x.note ? ` · ${x.note}` : ''}
                                                {x.closes_bill ? ` · ${tr('bill closed', 'බිල්පත වසා ඇත')}` : ''}
                                            </td>
                                            <td className="text-end text-success">{num(x.amount) !== 0 ? money(x.amount) : '—'}</td>
                                            <td></td>
                                            <td className="text-end">
                                                <button type="button" className="btn btn-sm btn-link text-danger p-0" disabled={busy} title={tr('Remove this payment', 'මෙම ගෙවීම ඉවත් කරන්න')} aria-label={tr('Remove this payment', 'මෙම ගෙවීම ඉවත් කරන්න')} onClick={() => removePayment(x)}>✕</button>
                                            </td>
                                        </tr>
                                    ))}
                                    {isOpen && (
                                        <tr><td colSpan={COLUMNS} className="p-0">
                                            <table className="table table-sm mb-0" style={{ background: '#f9fbe7' }}>
                                                <tbody>
                                                    {b.lines.map(l => (
                                                        <tr key={`${l.source || ''}-${l.id}`}>
                                                            <td className="ps-4 text-nowrap">{l.Date ? String(l.Date).slice(0, 10) : '—'}</td>
                                                            <td>{l.item_name}</td>
                                                            <td>{tr('Customer', 'පාරිභෝගික')}: {l.customer_code}</td>
                                                            <td className="text-end">{kg(l.SupplierWeight ?? l.weight)} kg</td>
                                                            <td className="text-end">× {money(l.SupplierPricePerKg)}</td>
                                                            <td className="text-end">{num(l.packs)} {tr('bags', 'මලු')}</td>
                                                            <td className="text-end fw-semibold">{money(l.SupplierTotal)}</td>
                                                            <td className="text-end" style={{ width: 50 }}>
                                                                <button type="button" className="btn btn-sm btn-outline-primary py-0" title={tr('Edit supplier weight / price', 'සැපයුම්කරු බර / මිල සංස්කරණය')}
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        const itemKey = (r) => String(r.item_code || r.item_name || '').toUpperCase();
                                                                        onEditLine(l, b.lines.filter((r) => itemKey(r) === itemKey(l)));
                                                                    }}>✏️</button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </td></tr>
                                    )}
                                </React.Fragment>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </>
    );
}
