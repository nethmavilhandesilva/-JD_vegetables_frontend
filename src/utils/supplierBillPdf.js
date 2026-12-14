// PDF download of supplier bills: the same A4 bill that is printed (utils/supplierBillPrint.js),
// one bill page on one A4 page, enlarged so it is easy to read on a phone.
import { buildSupplierA4Bill } from './supplierBillPrint';

const PAGE_W = 210, PAGE_H = 297; // A4, mm
const MAX_W = 160, TOP = 10; // widest bill on the page, space above and below it
const fileSafe = (text) => String(text).replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '_');

// bills: [{ code, billNo, date, advance, hire, rows }] in the order they go in the PDF;
// onProgress(done) after each bill
export const downloadSupplierBillsPdf = async (bills, fileName, onProgress = () => {}) => {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    // The bill is drawn in its own document, so the styles of the app do not change it
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;';
    document.body.appendChild(frame);
    try {
        let pages = 0;
        for (const [i, b] of bills.entries()) {
            const doc = frame.contentWindow.document;
            doc.open();
            doc.write(buildSupplierA4Bill(
                // Older data without `weight` falls back to the supplier weight
                b.rows.map(r => ({ ...r, weight: r.weight ?? r.SupplierWeight })),
                {
                    selectedSupplier: b.code, currentBillNo: b.billNo || '', printDate: b.date || null,
                    advanceAmount: Number(b.advance) || 0, hireAmount: Number(b.hire) || 0,
                    billWidth: '105mm', topMargin: '0mm',
                },
            ));
            doc.close();
            for (const el of doc.querySelectorAll('.bill-border')) {
                el.style.boxShadow = 'none';
                const canvas = await html2canvas(el, { scale: 3, backgroundColor: '#ffffff', logging: false });
                const scale = Math.min(MAX_W / canvas.width, (PAGE_H - TOP * 2) / canvas.height);
                const w = canvas.width * scale, h = canvas.height * scale;
                if (pages++) pdf.addPage();
                pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', (PAGE_W - w) / 2, TOP, w, h);
            }
            onProgress(i + 1);
        }
        pdf.save(`${fileSafe(fileName)}.pdf`);
    } finally {
        frame.remove();
    }
};
