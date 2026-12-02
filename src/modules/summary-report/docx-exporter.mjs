import {
  CLAIM_TYPE_LABELS,
  EVIDENCE_STATUS_LABELS,
  PROVENANCE_LABELS,
} from '../../shared/labels.mjs';

const TEXT_ENCODER = new TextEncoder();

// Standard IEEE 802.3 CRC-32 lookup table for PKZIP headers
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

/**
 * Create a valid uncompressed (Store method 0) PKZIP archive from { name, content } entries.
 */
function buildZipArchive(entries) {
  const { dosTime, dosDate } = dosDateTime();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = TEXT_ENCODER.encode(entry.name);
    const dataBytes =
      entry.content instanceof Uint8Array
        ? entry.content
        : TEXT_ENCODER.encode(entry.content);
    const checksum = crc32(dataBytes);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression method: 0 (Store)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
    cv.setUint16(10, 0, true); // Compression method: 0 (Store)
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // Extra field length
    cv.setUint16(32, 0, true); // Comment length
    cv.setUint16(34, 0, true); // Disk number start
    cv.setUint16(36, 0, true); // Internal attributes
    cv.setUint32(38, 0, true); // External attributes
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // EOCD signature
  ev.setUint16(4, 0, true); // Disk number
  ev.setUint16(6, 0, true); // Central dir start disk
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true); // Comment length

  const totalSize = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;

  for (const part of localParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  output.set(eocd, cursor);

  return output;
}

function escapeXml(value) {
  const safe = String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  return safe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wParagraph(text, { style = null, bold = false, italic = false, color = null, spaceAfter = 100 } = {}) {
  const pPrParts = [];
  if (style) pPrParts.push(`<w:pStyle w:val="${escapeXml(style)}"/>`);
  if (spaceAfter !== null) pPrParts.push(`<w:spacing w:after="${spaceAfter}"/>`);
  const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : '';

  const rPrParts = [];
  if (bold) rPrParts.push('<w:b/>');
  if (italic) rPrParts.push('<w:i/>');
  if (color) rPrParts.push(`<w:color w:val="${escapeXml(color)}"/>`);
  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';

  return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

function wRichParagraph(runsXml, { spaceAfter = 90 } = {}) {
  return `<w:p><w:pPr><w:spacing w:after="${spaceAfter}"/></w:pPr>${runsXml}</w:p>`;
}

function wRun(text, { bold = false, italic = false, color = null } = {}) {
  const rPrParts = [];
  if (bold) rPrParts.push('<w:b/>');
  if (italic) rPrParts.push('<w:i/>');
  if (color) rPrParts.push(`<w:color w:val="${escapeXml(color)}"/>`);
  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';
  return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function wHyperlink(rId, label) {
  return `<w:hyperlink r:id="${escapeXml(rId)}"><w:r><w:rPr><w:color w:val="1A5870"/><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">${escapeXml(label)}</w:t></w:r></w:hyperlink>`;
}

function wTable(headers, rowsXml, colWidthsDxa) {
  const gridCols = colWidthsDxa.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
  const headerCells = headers
    .map(
      (title, idx) =>
        `<w:tc><w:tcPr><w:tcW w:w="${colWidthsDxa[idx]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="EEF5F8"/></w:tcPr>${wParagraph(title, { bold: true, color: '15202B', spaceAfter: 40 })}</w:tc>`
    )
    .join('');

  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="9360" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="single" w:sz="4" w:space="0" w:color="D5DDE6"/>
        <w:left w:val="single" w:sz="4" w:space="0" w:color="D5DDE6"/>
        <w:bottom w:val="single" w:sz="4" w:space="0" w:color="D5DDE6"/>
        <w:right w:val="single" w:sz="4" w:space="0" w:color="D5DDE6"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="D5DDE6"/>
        <w:insideV w:val="single" w:sz="4" w:space="0" w:color="D5DDE6"/>
      </w:tblBorders>
      <w:tblCellMar>
        <w:top w:w="80" w:type="dxa"/>
        <w:left w:w="100" w:type="dxa"/>
        <w:bottom w:w="80" w:type="dxa"/>
        <w:right w:w="100" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid>${gridCols}</w:tblGrid>
    <w:tr>${headerCells}</w:tr>
    ${rowsXml.join('\n')}
  </w:tbl>`;
}

function wCell(paragraphsXml, widthDxa) {
  return `<w:tc><w:tcPr><w:tcW w:w="${widthDxa}" w:type="dxa"/></w:tcPr>${paragraphsXml}</w:tc>`;
}

/**
 * Generate a spec-compliant .docx (OpenXML + PKZIP) binary buffer from AnswerLens report data.
 *
 * @param {object} evidenceChecks Raw Module 4 output
 * @param {object} reportData Module 5 report model output
 * @returns {Uint8Array}
 */
export function buildDocxReportBytes(evidenceChecks, reportData) {
  if (!evidenceChecks || !reportData || reportData.overview.isEmpty) {
    throw new Error('Cannot export an empty report.');
  }

  const { overview, claimFindings, influenceSignals, nextChecks } = reportData;
  const { stats } = overview;

  // Register unique valid http/https external links for Word hyperlink relationships
  const linkRelMap = new Map();
  let nextRelNum = 2; // rId1 reserved for styles.xml
  for (const source of evidenceChecks.sources || []) {
    if (source?.url && /^https?:\/\//i.test(source.url) && !linkRelMap.has(source.url)) {
      linkRelMap.set(source.url, `rId${nextRelNum}`);
      nextRelNum += 1;
    }
  }

  const bodyParts = [];

  // 1. Header
  bodyParts.push(wParagraph('AnswerLens Report', { style: 'Title', spaceAfter: 60 }));
  const metaHeaderParts = [];
  if (overview.analysisDate) {
    metaHeaderParts.push(`Analysis date: ${overview.analysisDate}`);
  }
  if (overview.indicators.length > 0) {
    metaHeaderParts.push(`Indicators: ${overview.indicators.join(' · ')}`);
  }
  if (metaHeaderParts.length > 0) {
    bodyParts.push(wParagraph(metaHeaderParts.join('  |  '), { color: '425263', spaceAfter: 80 }));
  }
  bodyParts.push(
    wParagraph(`Scope & limitations: ${overview.scopeNote}`, {
      italic: true,
      color: '425263',
      spaceAfter: 160,
    })
  );

  // 2. At-a-glance summary
  bodyParts.push(wParagraph('At-a-Glance Summary', { style: 'Heading1', spaceAfter: 80 }));
  bodyParts.push(wParagraph(reportData.takeaway, { spaceAfter: 120 }));

  const statRow = `<w:tr>${[
    wCell(wParagraph(String(stats.claimCount), { bold: true, spaceAfter: 20 }), 1872),
    wCell(wParagraph(String(stats.someSupportCount), { bold: true, spaceAfter: 20 }), 1872),
    wCell(wParagraph(String(stats.disagreeCount), { bold: true, spaceAfter: 20 }), 1872),
    wCell(wParagraph(String(stats.relatedOnlyCount), { bold: true, spaceAfter: 20 }), 1872),
    wCell(wParagraph(String(stats.insufficientCount), { bold: true, spaceAfter: 20 }), 1872),
  ].join('')}</w:tr>`;

  bodyParts.push(
    wTable(
      [
        'Claims reviewed',
        'Some support',
        'Sources disagree',
        'Related only',
        'Not enough evidence',
      ],
      [statRow],
      [1872, 1872, 1872, 1872, 1872]
    )
  );
  bodyParts.push(wParagraph('', { spaceAfter: 100 }));

  // 3. Claim findings
  bodyParts.push(wParagraph('Claim Findings', { style: 'Heading1', spaceAfter: 80 }));

  for (const item of claimFindings) {
    const typeLabel = CLAIM_TYPE_LABELS[item.claimType] || item.claimType;
    const statusLabel =
      EVIDENCE_STATUS_LABELS[item.overallStatus] || item.overallStatusLabel;

    bodyParts.push(
      wParagraph(`Claim ${item.claimNumber} (${typeLabel}) — ${statusLabel}`, {
        style: 'Heading2',
        spaceAfter: 50,
      })
    );
    bodyParts.push(wParagraph(item.claimText, { bold: true, spaceAfter: 50 }));
    bodyParts.push(wParagraph(item.oneLineSummary, { color: '425263', spaceAfter: 60 }));

    // Source breakdown per claim
    for (const sa of item.sourceSummaries) {
      const rId = linkRelMap.get(sa.url);
      const runs = [];
      runs.push(wRun('• '));
      if (rId) {
        runs.push(wHyperlink(rId, sa.hostname || sa.url));
      } else {
        runs.push(wRun(sa.hostname || sa.url, { bold: true }));
      }
      const provTag = sa.isDemoFixture && sa.relationship !== 'not_assessed'
        ? 'Demo data · Heuristic'
        : PROVENANCE_LABELS[sa.provenance] || 'Not assessed';
      runs.push(wRun(` — ${sa.relationshipLabel} [${provTag}]: ${sa.explanation}`));
      bodyParts.push(wRichParagraph(runs.join(''), { spaceAfter: 40 }));

      if (sa.excerpt) {
        const excerptLabel = sa.isDemoFixture
          ? 'Illustrative demo summary: '
          : 'Retrieved summary: ';
        bodyParts.push(
          wParagraph(`${excerptLabel}“${sa.excerpt}”`, {
            italic: true,
            color: '425263',
            spaceAfter: 50,
          })
        );
      }
    }

    if (item.caveats.length > 0) {
      bodyParts.push(
        wParagraph(
          `Caveats: ${item.caveats.map((c) => c.text).join(' ')}`,
          { color: '96381A', spaceAfter: 120 }
        )
      );
    } else {
      bodyParts.push(wParagraph('', { spaceAfter: 60 }));
    }
  }

  // 4. Sources Reviewed Table
  bodyParts.push(wParagraph('Visible Sources Reviewed', { style: 'Heading1', spaceAfter: 80 }));
  const sourceRows = (evidenceChecks.sources || []).map((source) => {
    const rId = linkRelMap.get(source.url);
    const linkParagraph = rId
      ? wRichParagraph(wHyperlink(rId, source.hostname || source.url), { spaceAfter: 30 })
      : wParagraph(source.hostname || source.url, { spaceAfter: 30 });
    const titleParagraph = source.title
      ? wParagraph(source.title, { color: '425263', spaceAfter: 20 })
      : '';

    const statusLabel =
      source.isDemoFixture && source.retrievalStatus !== 'unavailable'
        ? 'Demo data (not live)'
        : source.retrievalStatus === 'retrieved'
          ? 'Metadata retrieved'
          : source.retrievalStatus === 'partially_available'
            ? 'Partially available'
            : 'Could not retrieve';

    const typeText = source.sourceType?.label
      ? `${source.sourceType.label} (est.)`
      : 'Unclassified';

    return `<w:tr>${[
      wCell(`${linkParagraph}${titleParagraph}`, 4200),
      wCell(wParagraph(statusLabel, { spaceAfter: 20 }), 1800),
      wCell(wParagraph(source.publishedAt || 'Unavailable', { spaceAfter: 20 }), 1360),
      wCell(wParagraph(typeText, { spaceAfter: 20 }), 2000),
    ].join('')}</w:tr>`;
  });

  bodyParts.push(
    wTable(
      ['Source & title', 'Retrieval status', 'Date', 'Estimated type'],
      sourceRows,
      [4200, 1800, 1360, 2000]
    )
  );
  bodyParts.push(wParagraph('', { spaceAfter: 100 }));

  // 5. Influence signals
  bodyParts.push(wParagraph('Visible Influence Signals', { style: 'Heading1', spaceAfter: 80 }));
  bodyParts.push(
    wParagraph(
      'Visible commercial or organizational interests provide context for how information may be framed—they are not proof of deliberate manipulation or inaccuracy.',
      { italic: true, color: '425263', spaceAfter: 80 }
    )
  );

  if (influenceSignals.length > 0) {
    for (const sig of influenceSignals) {
      const rId = linkRelMap.get(sig.url);
      const provText = PROVENANCE_LABELS[sig.provenance] || 'Heuristic';
      const runs = [
        wRun(`• ${sig.label} [${provText}] — `, { bold: true }),
        rId ? wHyperlink(rId, sig.hostname || sig.url) : wRun(sig.hostname || sig.url),
        wRun(`: ${sig.basis} ${sig.note}`),
      ];
      bodyParts.push(wRichParagraph(runs.join(''), { spaceAfter: 60 }));
    }
  } else {
    bodyParts.push(
      wParagraph(
        'No signals identified in the available information. Because full disclosures were not inspected, this does not establish that sources have no conflicts of interest.',
        { color: '425263', spaceAfter: 100 }
      )
    );
  }

  // 6. Next checks
  bodyParts.push(wParagraph('Next Checks', { style: 'Heading1', spaceAfter: 80 }));
  for (const step of nextChecks) {
    bodyParts.push(
      wRichParagraph(
        [
          wRun(`• ${step.action} `, { bold: true }),
          wRun(step.reason, { color: '425263' }),
        ].join(''),
        { spaceAfter: 60 }
      )
    );
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyParts.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="21"/>
        <w:szCs w:val="21"/>
        <w:color w:val="15202B"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr>
      <w:b/>
      <w:sz w:val="36"/>
      <w:szCs w:val="36"/>
      <w:color w:val="15202B"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr>
      <w:spacing w:before="180" w:after="80"/>
      <w:keepNext/>
    </w:pPr>
    <w:rPr>
      <w:b/>
      <w:sz w:val="26"/>
      <w:szCs w:val="26"/>
      <w:color w:val="1A5870"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr>
      <w:spacing w:before="120" w:after="40"/>
      <w:keepNext/>
    </w:pPr>
    <w:rPr>
      <w:b/>
      <w:sz w:val="22"/>
      <w:szCs w:val="22"/>
      <w:color w:val="15202B"/>
    </w:rPr>
  </w:style>
</w:styles>`;

  const docRels = [
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    ...[...linkRelMap.entries()].map(
      ([url, rId]) =>
        `<Relationship Id="${escapeXml(rId)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(url)}" TargetMode="External"/>`
    ),
  ];

  const documentRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${docRels.join('\n  ')}
</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  return buildZipArchive([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'word/_rels/document.xml.rels', content: documentRelsXml },
    { name: 'word/styles.xml', content: stylesXml },
    { name: 'word/document.xml', content: documentXml },
  ]);
}
