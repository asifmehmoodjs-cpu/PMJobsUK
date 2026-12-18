import { strToU8, zipSync } from 'fflate';
import type { ParsedCvEmployment } from '../../lib/supabase/types';

function xmlEscape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function paragraphXml(text: string, opts?: { bold?: boolean; sizeHalfPt?: number; bullet?: boolean }): string {
  const clean = text.trim();
  if (!clean) return '<w:p/>';
  const size = opts?.sizeHalfPt ?? 22; // 11pt
  const prefix = opts?.bullet ? '•  ' : '';
  return `<w:p><w:r><w:rPr>${opts?.bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xmlEscape(prefix + clean)}</w:t></w:r></w:p>`;
}

export interface ImprovedCvDocxInput {
  fullName: string;
  headline: string;
  contactLine: string;
  summary: string;
  improvedBullets: Array<{ rewritten: string }>;
  employmentHistory?: ParsedCvEmployment[];
  skills?: string[];
  certifications?: string[];
}

export function buildImprovedCvDocx(input: ImprovedCvDocxInput): Blob {
  const bodyParts: string[] = [];

  bodyParts.push(paragraphXml(input.fullName || 'Candidate CV', { bold: true, sizeHalfPt: 34 }));
  if (input.headline) bodyParts.push(paragraphXml(input.headline, { bold: true, sizeHalfPt: 24 }));
  if (input.contactLine) bodyParts.push(paragraphXml(input.contactLine, { sizeHalfPt: 20 }));

  bodyParts.push(paragraphXml('PROFESSIONAL SUMMARY', { bold: true, sizeHalfPt: 24 }));
  bodyParts.push(paragraphXml(input.summary));

  if (input.improvedBullets.length > 0) {
    bodyParts.push(paragraphXml('KEY DELIVERY ACHIEVEMENTS (OPTIMISED)', { bold: true, sizeHalfPt: 24 }));
    for (const b of input.improvedBullets) {
      bodyParts.push(paragraphXml(b.rewritten, { bullet: true }));
    }
  }

  if (input.skills && input.skills.length > 0) {
    bodyParts.push(paragraphXml('CORE PM SKILLS', { bold: true, sizeHalfPt: 24 }));
    bodyParts.push(paragraphXml(input.skills.join(' · ')));
  }

  if (input.certifications && input.certifications.length > 0) {
    bodyParts.push(paragraphXml('CERTIFICATIONS', { bold: true, sizeHalfPt: 24 }));
    bodyParts.push(paragraphXml(input.certifications.join(' · ')));
  }

  if (input.employmentHistory && input.employmentHistory.length > 0) {
    bodyParts.push(paragraphXml('EMPLOYMENT HISTORY', { bold: true, sizeHalfPt: 24 }));
    for (const role of input.employmentHistory) {
      const header = [role.title, role.company, [role.start, role.end].filter(Boolean).join(' – ')]
        .filter(Boolean)
        .join(' | ');
      if (header) bodyParts.push(paragraphXml(header, { bold: true, sizeHalfPt: 22 }));
      for (const bullet of role.bullets || []) {
        bodyParts.push(paragraphXml(bullet, { bullet: true }));
      }
    }
  }

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParts.join('\n    ')}
    <w:sectPr/>
  </w:body>
</w:document>`;

  const zipped = zipSync({
    '[Content_Types].xml': strToU8(contentTypesXml),
    '_rels/.rels': strToU8(relsXml),
    'word/document.xml': strToU8(documentXml),
  });

  const arrayCopy = new Uint8Array(zipped.byteLength);
  arrayCopy.set(zipped);
  return new Blob([arrayCopy], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}
