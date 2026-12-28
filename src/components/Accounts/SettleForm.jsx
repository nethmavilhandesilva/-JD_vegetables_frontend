import React, { useState } from 'react';
import { tr } from '../../i18n/language';

// Settle form of Accounts: customer bills (money received) and supplier bills (money paid).
// The full balance settles; less than the balance asks: fully settle with it, or a part payment.
//  - side: 'customer' | 'supplier' (wording)
//  - available: the customer's received amount / the supplier's paid amount not given to a bill yet
//  - total: several bills are settled together (a part payment cannot change the balance then)
//  - methods: ask how the new money came (cash / cheque / bank); cheque also asks its date
//  - onSave({ amount: new cash, credit_used, date, note, closes, adjustment, full, payment_method, cheque_date })
const money = (v) => (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cents = (v) => Math.round(v * 100) / 100;

const wording = (side) => (side === 'supplier' ? {
    enter: tr('Enter the amount paid.', 'ගෙවූ මුදල ඇතුළත් කරන්න.'),
    take: tr('Take it from the paid amount', 'ගෙවූ මුදලෙන් අඩු කරන්න'),
    date: tr('Paid date', 'ගෙවූ දිනය'),
    amountFrom: tr('Amount (from paid amount)', 'මුදල (ගෙවූ මුදලෙන්)'),
    amount: tr('Amount paid', 'ගෙවූ මුදල'),
    from: tr('From paid amount', 'ගෙවූ මුදලෙන්'),
    left: tr('Paid amount left', 'ඉතිරි ගෙවූ මුදල'),
    full: tr('Fully settle (move to Settled)', 'සම්පූර්ණයෙන් පියවන්න (පියවූ වෙත)'),
    partial: tr('Partial payment (keep in To pay)', 'කොටස් ගෙවීම (ගෙවිය යුතු ලෙස තබන්න)'),
} : {
    enter: tr('Enter the amount received.', 'ලැබුණු මුදල ඇතුළත් කරන්න.'),
    take: tr('Take it from the received amount', 'ලැබුණු මුදලෙන් අඩු කරන්න'),
    date: tr('Received date', 'ලැබුණු දිනය'),
    amountFrom: tr('Amount (from received amount)', 'මුදල (ලැබුණු මුදලෙන්)'),
    amount: tr('Amount received', 'ලැබුණු මුදල'),
    from: tr('From received', 'ලැබුණු මුදලෙන්'),
    left: tr('Received amount left', 'ඉතිරි ලැබුණු මුදල'),
    full: tr('Fully settle (move to Received)', 'සම්පූර්ණයෙන් පියවන්න (ලැබුණු වෙත)'),
    partial: tr('Partial payment (keep as credit)', 'කොටස් ගෙවීම (ණය ලෙස තබන්න)'),
});

const METHODS = [
    ['cash', tr('Cash', 'මුදල්')],
    ['cheque', tr('Cheque', 'චෙක්පත')],
    ['bank', tr('Bank', 'බැංකුව')],
];

export default function SettleForm({ side = 'customer', balance: rawBalance, available = 0, total = false, busy = false, methods = false, onSave, onCancel, onError }) {
    const text = wording(side);
    const balance = cents(rawBalance);
    const [form, setForm] = useState(() => {
        // With money not used yet: the typed amount is taken from it (prefilled with what can be
        // taken); without it, the typed amount is new cash
        const credit = Math.min(available, balance);
        return {
            useCredit: credit > 0, amount: String(cents(credit > 0 ? credit : balance)),
            date: new Date().toLocaleDateString('en-CA'), note: '', askPartial: false, newBalance: '',
            method: 'cash', chequeDate: '',
        };
    });
    const set = (change) => setForm(f => ({ ...f, ...change }));
    const typed = Math.max(0, Number(form.amount) || 0);
    // Only the part above the money not used yet is new cash
    const creditUsed = form.useCredit ? cents(Math.min(available, typed)) : 0;
    const cash = cents(typed - creditUsed);
    const balanceName = total ? tr('Total balance', 'මුළු ශේෂය') : tr('Bill balance', 'බිල් ශේෂය');

    const save = (mode = null) => {
        if (busy) return;
        if (!(typed > 0)) { onError(text.enter); return; }
        if (typed > balance + 0.009) { onError(tr(`The balance is only Rs. ${money(balance)}.`, `ශේෂය රු. ${money(balance)} පමණි.`)); return; }
        if (methods && form.method === 'cheque' && cash > 0 && !form.chequeDate) { onError(tr('Enter the cheque date.', 'චෙක්පත් දිනය ඇතුළත් කරන්න.')); return; }
        const covers = typed >= balance - 0.009;
        const left = cents(balance - typed);
        if (!covers && !mode) { set({ askPartial: true, newBalance: String(left) }); return; }
        let full = covers || mode === 'full';
        // Part payment of one bill: the balance left can be changed by hand (0 = the bill is settled)
        let adjustment = 0;
        if (!full && !total) {
            const wanted = form.newBalance === '' ? NaN : Number(form.newBalance);
            if (!Number.isFinite(wanted) || wanted < 0) { onError(tr('Enter the balance left (0 or more).', 'ඉතිරි ශේෂය ඇතුළත් කරන්න (0 හෝ වැඩි).')); return; }
            if (wanted < 0.01) full = true;
            else adjustment = cents(left - wanted);
        }
        onSave({
            amount: cash, credit_used: creditUsed, date: form.date, note: form.note.trim() || null, closes: full, adjustment, full,
            ...(methods && cash > 0 ? { payment_method: form.method, ...(form.method === 'cheque' ? { cheque_date: form.chequeDate } : {}) } : {}),
        });
    };

    return (
        <form className="d-flex flex-wrap align-items-end gap-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="w-100 small">
                {balanceName}: <b>Rs. {money(balance)}</b>
                {available > 0 && (
                    <label className="ms-3" style={{ cursor: 'pointer' }}>
                        <input type="checkbox" className="form-check-input me-1" checked={form.useCredit}
                            onChange={e => {
                                const use = e.target.checked;
                                set({ useCredit: use, askPartial: false, amount: String(cents(use ? Math.min(available, balance) : balance)) });
                            }} />
                        {text.take} (<b className="text-success">Rs. {money(available)}</b>)
                    </label>
                )}
            </div>
            {methods && (
                // How the new money came; a cheque is also added to Accounts -> Cheques
                <div className="w-100 d-flex flex-wrap align-items-center gap-3 small" role="radiogroup" aria-label={tr('Payment method', 'ගෙවීමේ ක්‍රමය')}>
                    <span className="fw-bold">{tr('Paid by', 'ගෙවූ ක්‍රමය')}:</span>
                    {METHODS.map(([value, label]) => (
                        <label key={value} className="mb-0" style={{ cursor: 'pointer' }}>
                            <input type="radio" name="settle-method" className="form-check-input me-1" value={value}
                                checked={form.method === value} onChange={() => set({ method: value })} />
                            {label}
                        </label>
                    ))}
                    {form.method === 'cheque' && (cash > 0
                        ? <span className="text-success fw-semibold">{tr(`A cheque of Rs. ${money(cash)} will be added to Cheques.`, `රු. ${money(cash)} චෙක්පතක් චෙක්පත් වෙත එක් වේ.`)}</span>
                        : <span className="text-muted">{tr('No new money: no cheque is added.', 'නව මුදලක් නැත: චෙක්පතක් එක් නොවේ.')}</span>)}
                </div>
            )}
            <div>
                <label className="small fw-bold d-block" htmlFor="settle-date">{text.date}</label>
                <input id="settle-date" type="date" className="form-control form-control-sm" required value={form.date} onChange={e => set({ date: e.target.value })} />
            </div>
            <div>
                <label className="small fw-bold d-block" htmlFor="settle-amount">{form.useCredit ? text.amountFrom : text.amount}</label>
                <input id="settle-amount" type="number" step="any" min="0" className="form-control form-control-sm" autoFocus value={form.amount} onChange={e => set({ amount: e.target.value, askPartial: false })} />
            </div>
            {methods && form.method === 'cheque' && cash > 0 && (
                <div>
                    <label className="small fw-bold d-block" htmlFor="settle-cheque-date">{tr('Cheque date', 'චෙක්පත් දිනය')}</label>
                    <input id="settle-cheque-date" type="date" className="form-control form-control-sm" required value={form.chequeDate} onChange={e => set({ chequeDate: e.target.value })} />
                </div>
            )}
            {form.useCredit && (
                // Live: what is taken from the money not used yet, any new cash, and what is left
                <div className="small align-self-center" aria-live="polite">
                    {text.from}: <b className="text-success">Rs. {money(creditUsed)}</b>
                    {cash > 0 && <> · {tr('New cash', 'නව මුදල්')}: <b>Rs. {money(cash)}</b></>}
                    <br />{text.left}: <b>Rs. {money(Math.max(0, available - creditUsed))}</b>
                    {' · '}{tr('Balance left', 'ඉතිරි ශේෂය')}: <b className="text-danger">Rs. {money(Math.max(0, balance - typed))}</b>
                </div>
            )}
            <div style={{ flex: '1 1 160px' }}>
                <label className="small fw-bold d-block" htmlFor="settle-note">{tr('Note', 'සටහන')}</label>
                <input id="settle-note" className="form-control form-control-sm" maxLength={200} value={form.note} onChange={e => set({ note: e.target.value })} placeholder={tr('Optional (cash / cheque no)', 'විකල්ප (මුදල් / චෙක් අංකය)')} />
            </div>
            {!form.askPartial && <button type="submit" className="btn btn-sm btn-success fw-bold" disabled={busy}>{busy ? '...' : tr('Save', 'සුරකින්න')}</button>}
            <button type="button" className="rec-btn py-1" onClick={onCancel}>{tr('Cancel', 'අවලංගු')}</button>
            {form.askPartial && (
                <div className="settle-ask w-100 p-2 rounded border border-warning" style={{ background: '#fffbeb' }}>
                    <div className="fw-bold mb-2">
                        {tr(`Rs. ${money(typed)} is less than the balance Rs. ${money(balance)}. Do you want to fully settle with this amount, or settle it partially?`,
                            `රු. ${money(typed)} ශේෂය රු. ${money(balance)} ට වඩා අඩුයි. මෙම මුදලින් සම්පූර්ණයෙන් පියවන්නද, නැතහොත් කොටසක් පියවන්නද?`)}
                    </div>
                    <div className="d-flex flex-wrap gap-2 align-items-center">
                        <button type="button" className="btn btn-sm btn-success fw-bold" disabled={busy} onClick={() => save('full')}>✓ {text.full}</button>
                        <button type="button" className="btn btn-sm btn-warning fw-bold" disabled={busy} onClick={() => save('partial')}>{text.partial}</button>
                        {total ? <span className="small">{tr('A part payment goes to the oldest bills first.', 'කොටස් ගෙවීම පැරණිතම බිල්පත්වලට මුලින්ම යයි.')}</span> : (
                            <>
                                <label className="small fw-bold mb-0 ms-2" htmlFor="settle-new-balance">{tr('Balance left', 'ඉතිරි ශේෂය')}: Rs.</label>
                                <input id="settle-new-balance" type="number" step="any" min="0" className="form-control form-control-sm text-end" style={{ width: 140 }}
                                    title={tr('Change it if the correct balance is different', 'නිවැරදි ශේෂය වෙනස් නම් මෙය වෙනස් කරන්න')}
                                    value={form.newBalance} disabled={busy} onChange={e => set({ newBalance: e.target.value })}
                                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save('partial'); } }} />
                            </>
                        )}
                    </div>
                </div>
            )}
        </form>
    );
}
