import { buildDocxReportBytes } from './docx-exporter.mjs';

export function getReportFilenameBase(reportData) {
  const datePart =
    reportData?.overview?.analysisDate || new Date().toISOString().slice(0, 10);
  return `AnswerLens-report-${datePart}`;
}

/**
 * Trigger browser print-to-PDF using clean @media print styles and a clean suggested filename.
 */
export function exportReportToPdf(reportData) {
  if (typeof window === 'undefined' || typeof window.print !== 'function') {
    throw new Error('Print / PDF export is unavailable in this environment.');
  }
  if (!reportData || reportData.overview?.isEmpty) {
    throw new Error('Generate a complete report before exporting.');
  }

  const originalTitle = document.title;
  const exportTitle = getReportFilenameBase(reportData);
  document.title = exportTitle;

  const restore = () => {
    document.title = originalTitle;
  };

  window.addEventListener('afterprint', restore, { once: true });

  try {
    window.print();
  } finally {
    // Fallback restore for browsers that block or delay afterprint.
    setTimeout(restore, 1500);
  }
}

/**
 * Generate and download a valid Word (.docx) file locally without external services.
 */
export function exportReportToDocx(evidenceChecks, reportData) {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') {
    throw new Error('File download is unavailable in this environment.');
  }

  const bytes = buildDocxReportBytes(evidenceChecks, reportData);
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const filename = `${getReportFilenameBase(reportData)}.docx`;
  const url = URL.createObjectURL(blob);

  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.append(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return filename;
}
