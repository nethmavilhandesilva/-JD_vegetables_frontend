import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { customerBalanceQuery } from '../../queries/salesEntryQueries';
import { tr } from '../../i18n/language';

// Billing screen, next to Select Customer: what the customer owes, the same figure as the Balance
// column of Accounts > Customers. `refreshOn`: any value that changes when sales records change.
export default function CustomerLoanBalance({ code, refreshOn }) {
    const queryClient = useQueryClient();
    const typed = String(code || '').trim().toUpperCase();
    // Ask once typing stops, not for every letter
    const [settled, setSettled] = useState(typed);
    useEffect(() => {
        const t = setTimeout(() => setSettled(typed), 250);
        return () => clearTimeout(t);
    }, [typed]);
    useEffect(() => {
        const t = setTimeout(() => queryClient.invalidateQueries({ queryKey: ['customerBalance'] }), 600);
        return () => clearTimeout(t);
    }, [refreshOn, queryClient]);

    const { data, isError } = useQuery({ ...customerBalanceQuery(settled), enabled: !!settled });
    const ready = !!typed && typed === settled;
    let text = '';
    if (ready && data !== undefined) text = `Rs. ${data.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    else if (ready && isError) text = tr('Not available', 'ලබා ගත නොහැක');
    else if (typed) text = '...';
    const owes = ready && data > 0.009;

    return (
        <div>
            <label className="se-label" htmlFor="customer_loan_balance">{tr('Loan Balance', 'ණය ශේෂය')}</label>
            <input id="customer_loan_balance" type="text" readOnly tabIndex={-1} value={text} placeholder="Rs. 0.00"
                title={tr('Balance from Accounts > Customers', 'ගිණුම් > පාරිභෝගිකයින් හි ශේෂය')}
                className={`se-input jd-mono se-loan-balance ${owes ? 'is-owing' : ''}`} style={{ width: '100%' }} />
        </div>
    );
}
