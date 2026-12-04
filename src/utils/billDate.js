// The system's working date (the red date in the top bar, from /settings; Day End moves it on).
// Layout sets it when the app loads. Bills print it instead of the computer's date.
let workingDate = null;
export const setWorkingDate = (value) => {
    const m = String(value ?? '').match(/^(\d{4}-\d{2}-\d{2})/);
    workingDate = m ? m[1] : null;
};

// Date printed on bills as day/month/year, e.g. 18/11/2026.
// Takes a Date or a 'YYYY-MM-DD' string (read as that calendar day). Nothing = the working date
// (the computer's date until the working date is loaded, e.g. on the public bill pages).
export const billDate = (value) => {
    if (value === undefined || value === null || value === '') value = workingDate || new Date();
    let d = value;
    if (typeof value === 'string') {
        const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (m) return `${m[3]}/${m[2]}/${m[1]}`;
        d = new Date(value);
    }
    if (!(d instanceof Date) || isNaN(d)) return String(value ?? '');
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${d.getFullYear()}`;
};

// BOX items (item name with "box" in any case, e.g. "Mango (Box)", "BOX GRAPES") have no bag
// cost: their Kuliya is not printed or charged on any bill.
export const isBoxItem = (record) => /box/i.test(String(record?.item_name ?? ''));

// Kuliya (bag cost) of one record on a bill: 0 for BOX items
export const billKuliya = (record) => (isBoxItem(record) ? 0 : (parseFloat(record?.Kuliya) || 0));

// Total Kuliya of the records on a bill (printed on bills as "Bag Cost"), BOX items left out
export const totalKuliya = (records = []) =>
    records.reduce((sum, r) => sum + billKuliya(r), 0);

// Print the "Bag Cost" line? Hidden only when every bag cost on the bill is from BOX items
// (total 0 and the bill has a BOX item); otherwise shown as before.
export const showBagCostLine = (records = []) =>
    totalKuliya(records) !== 0 || !records.some(isBoxItem);
