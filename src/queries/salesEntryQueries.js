import api from '../api';

// TanStack Query definitions for the billing screen (Sales Entry) and the top bar.
//
// Caching strategy:
//  - Customers, items, suppliers: shared cache, fresh for 5 min; refreshed quietly in the background.
//  - Today's sales: one shared query for the whole app. It polls every 3 s (only while the tab is
//    visible) and refreshes when the window gets focus. Each poll sends the version it holds; the
//    server answers {unchanged: true} when nothing changed, and then the cached object is kept as
//    it is, so nothing re-renders. Both Dual Bill panels use the same query: one request, not two.
//  - Loan amount of a customer: cached 15 s (clicking customers again does not ask again).
//  - Working date (/settings): cached 1 min instead of on every page change.

export const queryKeys = {
    customers: ['customers'],
    items: ['items'],
    suppliers: ['suppliers'],
    settings: ['settings'],
    salesToday: ['sales', 'today'],
    loanAmount: (code) => ['loanAmount', String(code || '').toUpperCase()],
};

// The endpoints answer a bare array or {data: [...]} / {customers: [...]}
const listOf = (data, key) => data?.data || data?.[key] || (Array.isArray(data) ? data : []);

const referenceList = (key, url) => ({
    queryKey: queryKeys[key],
    queryFn: async ({ signal }) => listOf((await api.get(url, { signal })).data, key),
    staleTime: 5 * 60 * 1000,
});
export const customersQuery = referenceList('customers', '/customers');
export const itemsQuery = referenceList('items', '/items');
export const suppliersQuery = referenceList('suppliers', '/suppliers');

export const settingsQuery = {
    queryKey: queryKeys.settings,
    queryFn: async ({ signal }) => {
        const { data } = await api.get('/settings', { signal });
        return data?.value || data?.[0]?.value || '';
    },
    staleTime: 60 * 1000,
};

// Today's sales: { sales, version, startedAt }. startedAt (when the request was sent) lets the
// screen ignore an answer that is older than a change made on screen meanwhile.
let forceNextSalesFetch = false;
export const salesTodayQuery = (queryClient) => ({
    queryKey: queryKeys.salesToday,
    queryFn: async ({ signal }) => {
        const previous = queryClient.getQueryData(queryKeys.salesToday);
        const force = forceNextSalesFetch;
        forceNextSalesFetch = false;
        const startedAt = Date.now();
        const params = !force && previous?.version ? { version: previous.version } : {};
        const { data } = await api.get('/sales', { params, signal });
        if (data?.unchanged && previous) return previous; // same object: nothing re-renders
        return { sales: listOf(data, 'sales'), version: data?.version || null, startedAt };
    },
    staleTime: 0,                       // opening the screen always checks (cheap: version only)
    refetchInterval: 3000,
    refetchIntervalInBackground: false, // no polling while the tab is hidden
    refetchOnWindowFocus: true,
});

/**
 * Refresh today's sales now and return the newest data. force = download the full list (not just
 * the version check) and cancel a poll that is already running.
 */
export const refreshSalesToday = async (queryClient, { force = false } = {}) => {
    if (force) forceNextSalesFetch = true;
    await queryClient.refetchQueries({ queryKey: queryKeys.salesToday, exact: true }, { cancelRefetch: force });
    return queryClient.getQueryData(queryKeys.salesToday);
};

export const loanAmountQuery = (code) => ({
    queryKey: queryKeys.loanAmount(code),
    queryFn: async () => {
        const { data } = await api.post('/get-loan-amount', { customer_short_name: code });
        return parseFloat(data?.total_loan_amount) || 0;
    },
    staleTime: 15 * 1000,
});

// What a customer owes: the Balance column of Accounts > Customers
export const customerBalanceQuery = (code) => ({
    queryKey: ['customerBalance', code],
    queryFn: async ({ signal }) => parseFloat((await api.get(`/accounts/customer-balance/${encodeURIComponent(code)}`, { signal })).data?.balance) || 0,
    staleTime: 15 * 1000,
    retry: 1,
});
