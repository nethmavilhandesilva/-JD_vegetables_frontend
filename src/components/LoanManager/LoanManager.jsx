import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import CreatableSelect from 'react-select/creatable'; 
import api from '../../api';
import Sidebar from '../Sidebar';
import { APP_BASE } from '../../config/paths';
import { tr } from '../../i18n/language';
import LoanDetailedReport from './LoanDetailedReport';

const formatCustomerOptions = (customers) => customers.map(c => ({
    value: c.id,
    label: `${c.short_name}`,
    shortName: c.short_name,
    creditLimit: c.credit_limit
}));

const formatSupplierOptions = (suppliers) => suppliers.map(s => ({
    value: s.code,
    label: `${s.code}`,
    shortName: s.code,
}));

const expenseOptions = [
    { value: 'petro', label: 'Petrol' },
    { value: 'diesel', label: 'Diesel' },
    { value: 'other', label: tr('Other expenses', 'වෙනත් වියදම්') }
];

// Types that can be chosen. Customer loans (old / today) are no longer entered here (see Old
// Customer Loans). A farmer loan is settled with its Settle button, which marks the same record
// settled (no new record); old "Farmers Settle Loans" (farmer_today) records can still be edited.
const LOAN_TYPES = ['farmer_old', 'ingoing', 'outgoing', 'returns'];

const money = (v) => (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const typeLabel = (type) => ({
    old: tr('Cus Settle Loans', 'වෙළෙන්දාගේ ලාද පරණ නය'),
    today: tr('Cus Loans', 'වෙළෙන්දාගේ අද දින නය ගැනීම'),
    farmer_old: tr('Farmers Loans', 'ගොවියා ලාද පරණ නය'),
    farmer_today: tr('Farmers Settle Loans', 'ගොවියා අද දින නය ගැනීම'),
    ingoing: tr('Other income', 'වෙනත් ලාභීම/ආදායම්'),
    outgoing: tr('Expenses', 'වි‍යදම්'),
    returns: 'Returns',
}[type] || type);


const getInitialFormState = () => ({
    loan_id: '',
    _method: 'POST',
    loan_type: LOAN_TYPES[0],
    settling_way: 'cash',
    customer_id: null,
    customer_short_name: '', // typed-in customer name when not picked from the list
    supplier_code: null,
    bill_no: '',
    amount: '',
    description: '',
    cheque_no: '',
    bank: '',
    cheque_date: new Date().toISOString().slice(0, 10),
    wasted_code: null,
    wasted_packs: '',
    wasted_weight: '',
    return_grn_code: null,
    return_item_code: '',
    return_bill_no: null,
    return_weight: '',
    return_packs: '',
    return_reason: '',
});

const LoanManager = () => {
    const [form, setForm] = useState(getInitialFormState());
    const [customersRaw, setCustomersRaw] = useState([]);
    const [suppliersRaw, setSuppliersRaw] = useState([]);
    const [grnCodes, setGrnCodes] = useState([]);
    const [loans, setLoans] = useState([]);
    const [billNos, setBillNos] = useState([]);
    const [totalLoanDisplay, setTotalLoanDisplay] = useState('');
    const [creditLimitMessage, setCreditLimitMessage] = useState('');
    const [loading, setLoading] = useState(true);
    const [isEditMode, setIsEditMode] = useState(false);
    const formRef = useRef(null);

    const isCustomerRelated = form.loan_type === 'old' || form.loan_type === 'today';
    const isFarmerRelated = form.loan_type === 'farmer_old' || form.loan_type === 'farmer_today';
    const isLoanRelated = isCustomerRelated || isFarmerRelated;
    const isSettlingWayVisible = form.loan_type === 'old' || form.loan_type === 'farmer_old';
    const isCheque = form.settling_way === 'cheque';
    const isReturns = form.loan_type === 'returns';
    const isIncomeOrExpense = form.loan_type === 'ingoing' || form.loan_type === 'outgoing';
    const isExpense = form.loan_type === 'outgoing';

    const fetchCustomers = useCallback(async () => {
        try {
            const { data } = await api.get('/customers');
            setCustomersRaw(data);
        } catch (error) {
            console.error('Error fetching customers:', error);
        }
    }, []);

    const fetchSuppliers = useCallback(async () => {
        try {
            const { data } = await api.get('/suppliers');
            setSuppliersRaw(Array.isArray(data) ? data : (data?.data || []));
        } catch (error) {
            console.error('Error fetching suppliers:', error);
        }
    }, []);

    // Date range filter at the top (Date column); both empty = all records
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [, setWorkingDate] = useState('');
    const rangeRef = useRef({ from: '', to: '' });
    const [showDetailedReport, setShowDetailedReport] = useState(false);
    const [tableLoading, setTableLoading] = useState(false);

    const fetchData = useCallback(async () => {
        try {
            const { from, to } = rangeRef.current;
            const params = (from || to)
                ? { start_date: from || to, end_date: to || from }
                : { all: 1 };
            const { data } = await api.get('/customers-loans/data', { params });
            setGrnCodes(data.grnCodes.map(code => ({ value: code, label: code })));
            setLoans(data.loans);
            if (data.settingDate) setWorkingDate(String(data.settingDate).slice(0, 10));
        } catch (error) {
            console.error('Error fetching initial loan data:', error);
        } finally {
            setLoading(false);
            setTableLoading(false);
        }
    }, []);

    const changeRange = (from, to) => {
        rangeRef.current = { from, to };
        setFromDate(from);
        setToDate(to);
        setTableLoading(true);
        fetchData();
    };

    // Settle button of a farmer loan: asks the amount the farmer settles now and saves it on the
    // same record (no new record). When the settled total reaches the loan amount the loan is
    // fully settled; otherwise it stays open with the rest. Only what is left counts in the
    // farmer's loan total. Undo clears the settlement.
    const [settlingId, setSettlingId] = useState(null);
    const [settle, setSettle] = useState(null); // { loan, loanAmount, settled, left, amount, saving, error }
    const loanParts = (loan) => {
        const loanAmount = Math.abs(Number(loan.amount) || 0);
        const settled = loan.status === 'settled' ? loanAmount : Math.min(loanAmount, Number(loan.settled_amount) || 0);
        return { loanAmount, settled, left: Math.max(0, Math.round((loanAmount - settled) * 100) / 100) };
    };
    const applySettleResult = (loan, data) => setLoans(list => list.map(l => (l.id === loan.id
        ? { ...l, status: data.status, settled_amount: data.settled_amount }
        : l)));
    const openSettle = (loan) => {
        const parts = loanParts(loan);
        setSettle({ loan, ...parts, amount: String(parts.left), saving: false, error: '' });
    };
    const submitSettle = async (e) => {
        e.preventDefault();
        if (!settle || settle.saving) return;
        const amount = Math.round((parseFloat(settle.amount) || 0) * 100) / 100;
        if (!(amount > 0)) { setSettle(prev => ({ ...prev, error: tr('Enter the amount settled.', 'පියවූ මුදල ඇතුළත් කරන්න.') })); return; }
        if (amount > settle.left + 0.009) {
            setSettle(prev => ({ ...prev, error: tr(`Only Rs. ${money(settle.left)} is left to settle.`, `පියවීමට ඉතිරිව ඇත්තේ රු. ${money(settle.left)} පමණි.`) }));
            return;
        }
        setSettle(prev => ({ ...prev, saving: true, error: '' }));
        try {
            const { data } = await api.post(`/customers-loans/${settle.loan.id}/settle`, { amount });
            applySettleResult(settle.loan, data);
            setSettle(null);
        } catch (error) {
            setSettle(prev => ({ ...prev, saving: false, error: error.response?.data?.message || tr('Could not save.', 'සුරැකිය නොහැක.') }));
        }
    };
    const undoSettle = async (loan) => {
        const who = loan.supplier_code || loan.customer_short_name || '';
        if (!window.confirm(tr(`Undo the settlement of ${who}'s loan (Rs. ${loan.display_amount})?`, `${who} ගේ ණය (රු. ${loan.display_amount}) පියවීම අහෝසි කරන්නද?`))) return;
        setSettlingId(loan.id);
        try {
            const { data } = await api.post(`/customers-loans/${loan.id}/settle`, { undo: true });
            applySettleResult(loan, data);
        } catch (error) {
            alert(error.response?.data?.message || tr('Could not save.', 'සුරැකිය නොහැක.'));
        } finally {
            setSettlingId(null);
        }
    };

    const fetchBillNos = useCallback(async () => {
        try {
            const { data } = await api.get('/api/all-bill-nos');
            setBillNos(data.map(bill => ({ value: bill, label: bill })));
        } catch (error) {
            console.error('Error fetching bill numbers:', error);
        }
    }, []);

    useEffect(() => {
        fetchCustomers();
        fetchSuppliers();
        fetchData();
        fetchBillNos();
    }, [fetchCustomers, fetchSuppliers, fetchData, fetchBillNos]);

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
    };

    // Customer: pick an existing customer, or type a new name (stored as customer_short_name)
    const handleCustomerChange = (selectedOption) => {
        if (!selectedOption) {
            setForm(prev => ({ ...prev, customer_id: null, customer_short_name: '' }));
        } else if (selectedOption.__isNew__) {
            setForm(prev => ({ ...prev, customer_id: null, customer_short_name: selectedOption.value.trim().toUpperCase() }));
        } else {
            setForm(prev => ({ ...prev, customer_id: selectedOption.value, customer_short_name: '' }));
        }
    };

    // Farmer: pick an existing supplier code, or type a new farmer name
    const handleFarmerChange = (selectedOption) => {
        setForm(prev => ({
            ...prev,
            supplier_code: selectedOption ? selectedOption.value.trim().toUpperCase() : null,
        }));
    };

    const handleLoanTypeChange = (e) => {
        const { value } = e.target;
        let resetFields = {};
        if (value === 'ingoing' || value === 'outgoing' || value === 'returns') {
            resetFields = { customer_id: null, customer_short_name: '', supplier_code: null, bill_no: '', settling_way: 'cash' };
        } else if (value === 'farmer_old' || value === 'farmer_today') {
            resetFields = { customer_id: null, customer_short_name: '' };
        } else {
            resetFields = { supplier_code: null };
        }

        if (value === 'returns') setIsEditMode(false);

        // The description is typed by hand: a new type starts with it empty
        setForm(prev => ({
            ...prev,
            loan_type: value,
            description: '',
            ...resetFields
        }));
    };

    const fetchLoanTotal = useCallback(async (totalUrl) => {
        if (totalUrl) {
            try {
                const res = await api.get(totalUrl);
                const totalAmount = Math.abs(parseFloat(res.data.total_amount));
                setTotalLoanDisplay(`(Total Loans: ${totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`);
            } catch (error) {
                setTotalLoanDisplay('(Could not fetch total loans)');
            }
        } else {
            setTotalLoanDisplay('');
        }
    }, []);

    useEffect(() => {
        let totalUrl = null;
        if (isCustomerRelated && form.customer_id) {
            totalUrl = `/customers/${form.customer_id}/loans-total`;
        } else if (isCustomerRelated && form.customer_short_name) {
            totalUrl = `/customers-loans-total-by-name?name=${encodeURIComponent(form.customer_short_name)}`;
        } else if (isFarmerRelated && form.supplier_code) {
            totalUrl = `/farmers/${encodeURIComponent(form.supplier_code)}/loans-total`;
        }
        fetchLoanTotal(totalUrl);
    }, [form.customer_id, form.customer_short_name, form.supplier_code, isCustomerRelated, isFarmerRelated, fetchLoanTotal]);

    useEffect(() => {
        const { customer_id, amount } = form;
        const submitButton = document.getElementById('submitButton');
        const selectedCustomerData = customersRaw.find(c => c.id === customer_id);
        const creditLimit = selectedCustomerData?.credit_limit;

        setCreditLimitMessage('');
        if (submitButton) submitButton.disabled = false;

        if (isCustomerRelated && customer_id && parseFloat(amount) > 0) {
            if (creditLimit && parseFloat(amount) > parseFloat(creditLimit)) {
                setCreditLimitMessage('Amount exceeds credit limit!');
                if (submitButton) submitButton.disabled = true;
            }
        }
    }, [form.customer_id, form.amount, customersRaw, isCustomerRelated]);

    // ⭐ Modified to accept a description to keep
    const handleCancelEdit = (preservedDescription = '') => {
        setIsEditMode(false);
        setForm({
            ...getInitialFormState(),
            description: preservedDescription || form.description,
            // Also keeping loan type for convenience (not a customer type left from editing an old record)
            loan_type: LOAN_TYPES.includes(form.loan_type) ? form.loan_type : LOAN_TYPES[0],
            settling_way: form.settling_way
        });
    };

    const handleSubmit = async (e, isReturn = false) => {
        e.preventDefault();
        setLoading(true);

        // ⭐ Store the description before the reset happens
        const currentDescription = form.description;

        let formData = { ...form };
        let url = isEditMode ? `/customers-loans/${form.loan_id}` : '/customers-loans';

        if (isReturn) {
            formData = { ...form, loan_type: 'returns', amount: 0, description: 'Return entry' };
            url = '/customers-loans';
        }

        try {
            const payload = isEditMode ? { ...formData, _method: 'PUT' } : formData;
            await api({ url, method: 'POST', data: payload });
            
            // ⭐ Pass the current description back into the reset function
            handleCancelEdit(currentDescription);
            
            fetchData();
            fetchCustomers();
        } catch (error) {
            alert(error.response?.data?.message || 'An unexpected error occurred.');
        } finally {
            setLoading(false);
        }
    };

    const handleEdit = (loan) => {
        setIsEditMode(true);
        setForm({
            ...getInitialFormState(),
            loan_id: loan.id,
            _method: 'PUT',
            loan_type: loan.loan_type,
            settling_way: loan.settling_way || 'cash',
            customer_id: loan.customer_id,
            customer_short_name: (!loan.customer_id && !loan.supplier_code) ? (loan.customer_short_name || '') : '',
            supplier_code: loan.supplier_code || null,
            bill_no: loan.bill_no || '',
            amount: Math.abs(loan.amount),
            description: loan.description,
            cheque_no: loan.cheque_no || '',
            bank: loan.bank || '',
            cheque_date: loan.cheque_date || new Date().toISOString().slice(0, 10),
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Are you sure you want to delete this record?')) return;
        try {
            await api.delete(`/customers-loans/${id}`);
            fetchData();
            fetchCustomers();
        } catch (error) {
            alert('Failed to delete record.');
        }
    };

    const customerOptions = useMemo(() => formatCustomerOptions(customersRaw), [customersRaw]);
    const supplierOptions = useMemo(() => formatSupplierOptions(suppliersRaw), [suppliersRaw]);

    // Enter moves the cursor to the next field instead of submitting the form.
    // For dropdowns, react-select picks the highlighted option first, then focus moves on.
    // Enter on the submit button still submits. Loan-type radios are skipped as targets.
    const handleFormKeyDown = (e) => {
        if (e.key !== 'Enter' || e.target.type === 'submit') return;
        e.preventDefault();

        const current = e.target;
        setTimeout(() => {
            const form = formRef.current;
            if (!form) return;
            const fields = Array.from(form.querySelectorAll(
                'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button[type="submit"]:not([disabled])'
            )).filter(el => el.type !== 'radio' && el.offsetParent !== null);

            // Field after the current one in page order (works for radios, which are not in the list)
            const next = fields.find(el => current.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
            if (next) next.focus();
        }, 0);
    };

    const customFilter = (option, searchText) => {
        const term = searchText.toLowerCase().trim();
        const optionText = option.label.toLowerCase();
        if (term.length === 1 && option.data && option.data.shortName) {
            return option.data.shortName.toLowerCase().startsWith(term);
        }
        return optionText.includes(term);
    };

    if (loading) return <div className="text-center mt-5">Loading...</div>;

    return (
        <div style={{ display: 'flex', minHeight: '100vh' }}>
            <Sidebar />
            <div style={{ marginLeft: '260px', flexGrow: 1, padding: '20px', width: 'calc(100vw - 260px)' }}>
                <style>{`
                    body { background: var(--jd-page-bg) !important; }
                    .custom-card { background-color: var(--jd-form-panel-dark) !important; color: var(--text-strong, #fff); padding: 25px; border-radius: 10px; }
                    .form-control, .form-select { padding: 0.15rem 0.4rem !important; font-size: 0.75rem !important; border: 1px solid black !important; color: black !important; font-weight: bold !important; background-color: white !important; }
                    .table td, .table th { padding: 0.3rem; font-size: 0.875rem; }
                    label { font-weight: 500; margin-bottom: 0.2rem; color: #fff; }
                    .table th { background-color: #006600; color: white; }
                    .bg-custom-dark { background-color: var(--jd-form-panel-dark) !important; color: var(--text-strong, #fff); }
                    .creatable-select__control { min-height: 25px !important; border-color: black !important; box-shadow: none !important; }
                `}</style>

                <div className="custom-card">
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4">
                        <h3 className="mb-0">{tr('Loan Management Board', 'ණය කළමනාකරණ පුවරුව')}</h3>
                        <div className="d-flex align-items-center gap-2">
                            <label className="fw-bold mb-0 text-nowrap" htmlFor="loanFromDate">{tr('From', 'සිට')}</label>
                            <input id="loanFromDate" type="date" className="form-control form-control-sm" style={{ width: 150 }}
                                value={fromDate} max={toDate || undefined}
                                onChange={(e) => changeRange(e.target.value, toDate)} />
                            <label className="fw-bold mb-0 text-nowrap" htmlFor="loanToDate">{tr('To', 'දක්වා')}</label>
                            <input id="loanToDate" type="date" className="form-control form-control-sm" style={{ width: 150 }}
                                value={toDate} min={fromDate || undefined}
                                onChange={(e) => changeRange(fromDate, e.target.value)} />
                            {(fromDate || toDate) && (
                                <button type="button" className="btn btn-sm btn-warning fw-bold text-nowrap"
                                    onClick={() => changeRange('', '')}>
                                    ✕ {tr('All records', 'සියලු වාර්තා')}
                                </button>
                            )}
                        </div>
                    </div>

                    <form ref={formRef} onSubmit={e => handleSubmit(e, isReturns)} onKeyDown={handleFormKeyDown} className="p-3 border border-2 border-dark rounded bg-custom-dark">
                        <div className="row gy-2">
                            <div className="col-md-8">
                                {(LOAN_TYPES.includes(form.loan_type) ? LOAN_TYPES : [form.loan_type, ...LOAN_TYPES]).map(type => (
                                    <label key={type} className="me-3">
                                        <input type="radio" name="loan_type" value={type} checked={form.loan_type === type} onChange={handleLoanTypeChange} />
                                        {' '}
                                        {typeLabel(type)}
                                    </label>
                                ))}
                            </div>

                            {isSettlingWayVisible && (
                                <div className="col-md-4">
                                    <label className="text-form-label d-block"><strong>{tr('Payment Method:', 'ගෙවීමේ ක්‍රමය:')}</strong></label>
                                    {['cash', 'cheque'].map(way => (
                                        <label key={way} className="me-3">
                                            <input type="radio" name="settling_way" value={way} checked={form.settling_way === way} onChange={handleInputChange} />
                                            {' '} {way.charAt(0).toUpperCase() + way.slice(1)}
                                        </label>
                                    ))}
                                </div>
                            )}

                            {isCustomerRelated && (
                                <div className="col-md-4">
                                    <label className="text-form-label">{tr('Customer', 'ගෙණුම්කරු')}</label>
                                    <CreatableSelect
                                        options={customerOptions}
                                        onChange={handleCustomerChange}
                                        value={
                                            customerOptions.find(opt => opt.value === form.customer_id) ||
                                            (form.customer_short_name ? { value: form.customer_short_name, label: form.customer_short_name } : null)
                                        }
                                        formatCreateLabel={(inputValue) => `${tr('New customer', 'නව ගෙණුම්කරු')}: ${inputValue.toUpperCase()}`}
                                        filterOption={customFilter}
                                        placeholder="-- Select Customer --"
                                        isClearable
                                        classNamePrefix="select"
                                        styles={{
                                            option: (provided) => ({ ...provided, fontWeight: 'bold', color: '#000' }),
                                            singleValue: (provided) => ({ ...provided, fontWeight: 'bold', color: '#000' }),
                                        }}
                                    />
                                </div>
                            )}

                            {isFarmerRelated && (
                                <div className="col-md-4">
                                    <label className="text-form-label">{tr('Farmer', 'ගොවියා')}</label>
                                    <CreatableSelect
                                        options={supplierOptions}
                                        onChange={handleFarmerChange}
                                        value={
                                            supplierOptions.find(opt => opt.value === form.supplier_code) ||
                                            (form.supplier_code ? { value: form.supplier_code, label: form.supplier_code } : null)
                                        }
                                        formatCreateLabel={(inputValue) => `${tr('New farmer', 'නව ගොවියා')}: ${inputValue.toUpperCase()}`}
                                        filterOption={customFilter}
                                        placeholder="-- Select Farmer --"
                                        isClearable
                                        classNamePrefix="select"
                                        styles={{
                                            option: (provided) => ({ ...provided, fontWeight: 'bold', color: '#000' }),
                                            singleValue: (provided) => ({ ...provided, fontWeight: 'bold', color: '#000' }),
                                        }}
                                    />
                                </div>
                            )}

                            {isLoanRelated && !isCheque && (
                                <div className="col-md-3">
                                    <label className="text-form-label">{tr('Bill No', 'බිල් අං')}</label>
                                    <input type="text" className="form-control form-control-sm" name="bill_no" value={form.bill_no} onChange={handleInputChange} />
                                </div>
                            )}

                            {!isReturns && (
                                <div className="row gx-2 mt-2">
                                    <div className={`col-md-${isIncomeOrExpense ? 4 : 2}`}>
                                        <label className="text-form-label">{tr('Amount', 'මුදල')}</label>
                                        <input type="number" step="0.01" className="form-control form-control-sm" name="amount" value={form.amount} onChange={handleInputChange} required />
                                        {isCustomerRelated && <span className="text-danger small fw-bold">{creditLimitMessage}</span>}
                                    </div>
                                    <div className={`col-md-${isIncomeOrExpense ? 8 : 5}`}>
                                        <label className="text-form-label">{tr('Description', 'විස්තරය')}</label>
                                        <input type="text" className="form-control form-control-sm" name="description" maxLength={255} autoComplete="off"
                                            list={isExpense ? 'loan-expense-options' : undefined}
                                            value={form.description} onChange={handleInputChange} placeholder={tr('Type a description', 'විස්තරය ටයිප් කරන්න')} />
                                        {isExpense && (
                                            <datalist id="loan-expense-options">
                                                {expenseOptions.map(o => <option key={o.value} value={o.label} />)}
                                            </datalist>
                                        )}
                                        {isLoanRelated && <span className="text-white-50 small fw-bold">{totalLoanDisplay}</span>}
                                    </div>
                                </div>
                            )}

                            {isSettlingWayVisible && isCheque && (
                                <div className="col-md-6 mt-2">
                                    <div className="border rounded p-2 bg-light text-dark">
                                        <h6 className="text-success fw-bold">{tr('Cheque Details', 'චෙක් විස්තර')}</h6>
                                        <div className="row g-2">
                                            <div className="col-4">
                                                <label className="text-dark small">{tr('Date', 'දිනය')}</label>
                                                <input type="date" className="form-control form-control-sm" name="cheque_date" value={form.cheque_date} onChange={handleInputChange} />
                                            </div>
                                            <div className="col-4">
                                                <label className="text-dark small">{tr('Number', 'අංකය')}</label>
                                                <input type="text" className="form-control form-control-sm" name="cheque_no" value={form.cheque_no} onChange={handleInputChange} />
                                            </div>
                                            <div className="col-4">
                                                <label className="text-dark small">{tr('Bank', 'බැංකුව')}</label>
                                                <input type="text" className="form-control form-control-sm" name="bank" value={form.bank} onChange={handleInputChange} />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {!isReturns && (
                                <div className="col-12 mt-3">
                                    <button type="submit" className={`btn btn-sm ${isEditMode ? 'btn-success' : 'btn-light'}`} id="submitButton" disabled={loading || (isCustomerRelated && creditLimitMessage)}>
                                        {isEditMode ? 'Update Loan' : 'Add'}
                                    </button>
                                    {isEditMode && <button type="button" className="btn btn-sm btn-secondary ms-2" onClick={() => handleCancelEdit(form.description)}>Cancel</button>}
                                </div>
                            )}
                        </div>
                    </form>

                    <h4 className="mt-4">
                        {tr('Loan Records', 'ණය වාර්තා')}
                        {(fromDate || toDate) && (
                            <span className="text-warning"> {(fromDate || toDate) === (toDate || fromDate) ? (fromDate || toDate) : `${fromDate} → ${toDate}`}</span>
                        )}
                        <span className="text-white-50 fs-6 ms-2">({loans.length})</span>
                        {tableLoading && <span className="spinner-border spinner-border-sm ms-2" role="status" />}
                    </h4>
                    <div className="table-responsive">
                        <table className="table table-bordered table-sm mt-2 bg-white text-dark">
                            <thead>
                                <tr className="text-center">
                                    <th>{tr('Date', 'දිනය')}</th>
                                    <th>{tr('Description', 'විස්තරය')}</th>
                                    <th>{tr('Amount', 'මුදල')}</th>
                                    <th>{tr('Time', 'විලා')}</th>
                                    <th>{tr('Type', 'වර්ගය')}</th>
                                    <th>{tr('Bill No', 'බිල්පත් අං')}</th>
                                    <th>{tr('Actions', 'ක්‍රියා')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loans.length > 0 ? (
                                    loans.map(loan => (
                                        <tr key={loan.id}>
                                            <td className="text-nowrap">{loan.date || '-'}</td>
                                            <td>{loan.description}</td>
                                            <td className="text-end">{loan.display_amount}</td>
                                            <td>{loan.customer_short_name}</td>
                                            <td>{typeLabel(loan.loan_type)}</td>
                                            <td className="text-center">{loan.bill_no || '-'}</td>
                                            <td className="text-center text-nowrap">
                                                {loan.loan_type === 'farmer_old' && loan.status !== 'return' && (() => {
                                                    const { settled, left } = loanParts(loan);
                                                    return (
                                                        <>
                                                            {left <= 0.009
                                                                ? <span className="badge bg-success me-1 align-middle">✓ {tr('Fully settled', 'සම්පූර්ණයෙන් පියවා ඇත')}</span>
                                                                : settled > 0 && (
                                                                    <span className="badge bg-warning text-dark me-1 align-middle" title={tr(`Settled Rs. ${money(settled)}`, `පියවූ රු. ${money(settled)}`)}>
                                                                        {tr('Part settled', 'කොටසක් පියවා ඇත')} · {tr('left', 'ඉතිරි')} Rs. {money(left)}
                                                                    </span>
                                                                )}
                                                            {left > 0.009 && (
                                                                <button className="btn btn-xs btn-success me-1" disabled={settlingId === loan.id} onClick={() => openSettle(loan)}>{tr('Settle', 'පියවන්න')}</button>
                                                            )}
                                                            {settled > 0 && (
                                                                <button className="btn btn-xs btn-secondary me-1" disabled={settlingId === loan.id} onClick={() => undoSettle(loan)}>{tr('Undo', 'අහෝසි')}</button>
                                                            )}
                                                        </>
                                                    );
                                                })()}
                                                <button className="btn btn-xs btn-warning me-1" onClick={() => handleEdit(loan)}>{tr('Edit', 'සංස්කරණය')}</button>
                                                <button className="btn btn-xs btn-danger" onClick={() => handleDelete(loan.id)}>{tr('Delete', 'මකන්න')}</button>
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr><td colSpan="7" className="text-center">{(fromDate || toDate) ? tr('No loan records found in this date range', 'මෙම දින පරාසයේ ණය වාර්තා කිසිවක් සොයාගත නොහැක') : tr('No loan records found', 'ණය වාර්තා කිසිවක් සොයාගත නොහැක')}</td></tr>
                                )}
                            </tbody>
                        </table>
                        <div className="d-flex flex-wrap gap-2 mt-3">
                            <a href={`${APP_BASE}/loan-report`} className="btn btn-sm btn-dark">{tr('Loan Report', 'ණය වාර්තාව')}</a>
                            <button type="button" className="btn btn-sm btn-warning fw-bold" onClick={() => setShowDetailedReport(true)}>
                                📋 {tr('Detailed Loan Report', 'සවිස්තර ණය වාර්තාව')}
                            </button>
                        </div>
                        {settle && (
                            <div className="modal d-block" tabIndex="-1" style={{ background: 'rgba(0,0,0,0.6)' }}
                                onClick={() => !settle.saving && setSettle(null)}
                                onKeyDown={(e) => { if (e.key === 'Escape' && !settle.saving) setSettle(null); }}>
                                <div className="modal-dialog modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
                                    <form className="modal-content text-dark" onSubmit={submitSettle}>
                                        <div className="modal-header bg-success text-white py-2">
                                            <h5 className="modal-title">{tr('Settle farmer loan', 'ගොවි ණය පියවීම')} — {settle.loan.supplier_code || settle.loan.customer_short_name}</h5>
                                            <button type="button" className="btn-close btn-close-white" disabled={settle.saving} onClick={() => setSettle(null)} />
                                        </div>
                                        <div className="modal-body">
                                            <table className="table table-sm mb-3">
                                                <tbody>
                                                    <tr><td>{tr('Loan', 'ණය')} ({settle.loan.date})</td><td className="text-end fw-bold">Rs. {money(settle.loanAmount)}</td></tr>
                                                    <tr><td>{tr('Settled so far', 'මෙතෙක් පියවූ')}</td><td className="text-end">Rs. {money(settle.settled)}</td></tr>
                                                    <tr><td>{tr('Left to settle', 'පියවීමට ඉතිරි')}</td><td className="text-end fw-bold text-danger">Rs. {money(settle.left)}</td></tr>
                                                </tbody>
                                            </table>
                                            <label className="form-label text-dark fw-bold" htmlFor="settleAmount">{tr('Amount the farmer settles now', 'ගොවියා දැන් පියවන මුදල')}</label>
                                            <input id="settleAmount" type="number" step="0.01" min="0" autoFocus className="form-control"
                                                value={settle.amount} onChange={(e) => setSettle(prev => ({ ...prev, amount: e.target.value, error: '' }))} />
                                            {(() => {
                                                const a = Math.round((parseFloat(settle.amount) || 0) * 100) / 100;
                                                if (!(a > 0) || a > settle.left + 0.009) return null;
                                                const rest = Math.round((settle.left - a) * 100) / 100;
                                                return rest <= 0.009
                                                    ? <div className="badge bg-success fs-6 fw-bold mt-2 text-wrap">✓ {tr('The loan will be fully settled.', 'ණය සම්පූර්ණයෙන් පියවේ.')}</div>
                                                    : <div className="badge bg-warning text-dark fs-6 fw-bold mt-2 text-wrap">{tr(`Not fully settled: Rs. ${money(rest)} will be left.`, `සම්පූර්ණයෙන් පියවී නැත: රු. ${money(rest)} ඉතිරි වේ.`)}</div>;
                                            })()}
                                            {settle.error && <div className="alert alert-danger py-1 px-2 small fw-bold mt-2 mb-0">{settle.error}</div>}
                                        </div>
                                        <div className="modal-footer py-2">
                                            <button type="button" className="btn btn-secondary btn-sm" disabled={settle.saving} onClick={() => setSettle(null)}>{tr('Cancel', 'අවලංගු කරන්න')}</button>
                                            <button type="submit" className="btn btn-success btn-sm fw-bold" disabled={settle.saving}>
                                                {settle.saving ? tr('Saving…', 'සුරකිමින්…') : tr('Save', 'සුරකින්න')}
                                            </button>
                                        </div>
                                    </form>
                                </div>
                            </div>
                        )}
                        <LoanDetailedReport isOpen={showDetailedReport} onClose={() => setShowDetailedReport(false)}
                            codeOptions={[...new Set([...customersRaw.map(c => c.short_name), ...suppliersRaw.map(s => s.code)].filter(Boolean).map(c => String(c).toUpperCase()))].sort()} />
                    </div>
                </div>
            </div>
        </div>
    );
};

export default LoanManager;