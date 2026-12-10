// Builds an A4 PDF from a rendered document sheet (the hidden, unscaled copy).
export async function makePdf(element, filename) {
  const { default: html2pdf } = await import('html2pdf.js');
  await document.fonts?.ready;
  const worker = html2pdf().set({
    margin: 0,
    filename,
    image: { type: 'jpeg', quality: 0.96 },
    html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: 794 },
    jsPDF: { unit: 'px', format: [794, 1123], orientation: 'portrait', hotfixes: ['px_scaling'] },
    pagebreak: { mode: ['css', 'legacy'] },
  }).from(element);
  const blob = await worker.outputPdf('blob');
  return new File([blob], filename, { type: 'application/pdf' });
}

export function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const canShareFiles = (file) => {
  try { return !!navigator.canShare?.({ files: [file] }); } catch { return false; }
};
