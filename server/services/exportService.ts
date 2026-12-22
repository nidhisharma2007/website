import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import PDFDocument from 'pdfkit';
import type { ProjectState } from '../../shared/types.js';

function safeFilename(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || 'briefready-project-brief';
}

export function getExportFilename(project: ProjectState, ext: 'docx' | 'pdf'): string {
  return `${safeFilename(project.brief?.title || project.meta.title)}.${ext}`;
}

export async function generateBriefDocx(project: ProjectState): Promise<Buffer> {
  if (!project.brief) {
    throw new Error('Generate the project brief before exporting.');
  }

  const children: Paragraph[] = [
    new Paragraph({
      children: [
        new TextRun({
          text: 'BRIEFREADY · PROJECT BRIEF',
          size: 18,
          bold: true,
          color: '0F766E',
          font: 'Calibri',
        }),
      ],
      spacing: { after: 120 },
    }),
    new Paragraph({
      text: project.brief.title || project.meta.title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 140 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Field: ${project.meta.field || 'General'}   |   Generated: ${new Date(
            project.brief.updatedAt
          ).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}   |   Perspectives: ${project.meta.roles.map((r) => r.roleName).join(', ')}`,
          size: 19,
          color: '4B5563',
          font: 'Calibri',
        }),
      ],
      border: {
        bottom: { color: 'D1D5DB', size: 6, space: 8, style: BorderStyle.SINGLE },
      },
      spacing: { after: 280 },
    }),
  ];

  for (const section of project.brief.sections) {
    children.push(
      new Paragraph({
        text: section.title,
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 260, after: 100 },
      })
    );

    if (section.hasAssumptionsOrPending) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: 'Contains pending information or items requiring verification.',
              italics: true,
              size: 18,
              color: 'B45309',
              font: 'Calibri',
            }),
          ],
          spacing: { after: 80 },
        })
      );
    }

    const lines = section.content.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith('- ') || line.startsWith('* ')) {
        children.push(
          new Paragraph({
            text: line.slice(2).trim(),
            bullet: { level: 0 },
            spacing: { after: 60 },
          })
        );
      } else {
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: line,
                size: 21,
                color: '1F2937',
                font: 'Calibri',
              }),
            ],
            spacing: { after: 100 },
          })
        );
      }
    }
  }

  if (project.brief.deliverablesChecklist.length > 0) {
    children.push(
      new Paragraph({
        text: 'Deliverables Checklist',
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 300, after: 120 },
      })
    );
    for (const item of project.brief.deliverablesChecklist) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `${item.checked ? '☑' : '☐'}  `,
              size: 21,
              color: item.checked ? '15803D' : '4B5563',
            }),
            new TextRun({
              text: item.label,
              size: 21,
              color: '111827',
              font: 'Calibri',
            }),
            new TextRun({
              text: item.reqTitle ? `  (${item.reqTitle} · ${item.perspective})` : `  (${item.perspective})`,
              size: 18,
              color: '6B7280',
              font: 'Calibri',
            }),
          ],
          spacing: { after: 70 },
        })
      );
    }
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 400 },
      children: [
        new TextRun({
          text: 'Compiled by BriefReady — The Adaptive Requirement Compiler.',
          size: 17,
          color: '6B7280',
          italics: true,
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

export async function generateBriefPdf(project: ProjectState): Promise<Buffer> {
  if (!project.brief) {
    throw new Error('Generate the project brief before exporting.');
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      margin: 52,
      size: 'A4',
      info: {
        Title: project.brief!.title || project.meta.title,
        Author: 'BriefReady',
        Subject: 'Compiled Project Brief',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#0F766E')
      .text('BRIEFREADY  ·  PROJECT BRIEF');

    doc.moveDown(0.35);
    doc
      .font('Helvetica-Bold')
      .fontSize(20)
      .fillColor('#111827')
      .text(project.brief!.title || project.meta.title, { lineGap: 4 });

    doc.moveDown(0.3);
    const metaParts = [
      `Field: ${project.meta.field || 'General'}`,
      `Updated: ${new Date(project.brief!.updatedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })}`,
    ];
    doc.font('Helvetica').fontSize(9.5).fillColor('#4B5563').text(metaParts.join('  |  '));

    if (project.meta.roles.length > 0) {
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#6B7280')
        .text(`Perspectives: ${project.meta.roles.map((r) => r.roleName).join(', ')}`);
    }

    doc.moveDown(0.6);
    doc
      .strokeColor('#D1D5DB')
      .lineWidth(0.75)
      .moveTo(doc.page.margins.left, doc.y)
      .lineTo(doc.page.width - doc.page.margins.right, doc.y)
      .stroke();
    doc.moveDown(0.9);

    for (const section of project.brief!.sections) {
      if (doc.y > doc.page.height - 140) {
        doc.addPage();
      }
      doc
        .font('Helvetica-Bold')
        .fontSize(12.5)
        .fillColor('#0F172A')
        .text(section.title);

      if (section.hasAssumptionsOrPending) {
        doc
          .moveDown(0.15)
          .font('Helvetica-Oblique')
          .fontSize(8.5)
          .fillColor('#B45309')
          .text('Note: Includes pending items or assumptions requiring confirmation.');
      }

      doc.moveDown(0.3);
      const lines = section.content.split(/\r?\n/);
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (doc.y > doc.page.height - 90) {
          doc.addPage();
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          doc
            .font('Helvetica')
            .fontSize(9.8)
            .fillColor('#1F2937')
            .text(`•  ${line.slice(2).trim()}`, {
              indent: 12,
              lineGap: 2.5,
            });
        } else {
          doc
            .font('Helvetica')
            .fontSize(9.8)
            .fillColor('#1F2937')
            .text(line, { lineGap: 2.5 });
        }
        doc.moveDown(0.2);
      }
      doc.moveDown(0.75);
    }

    if (project.brief!.deliverablesChecklist.length > 0) {
      if (doc.y > doc.page.height - 160) {
        doc.addPage();
      }
      doc
        .font('Helvetica-Bold')
        .fontSize(12.5)
        .fillColor('#0F172A')
        .text('Deliverables Checklist');
      doc.moveDown(0.4);

      for (const item of project.brief!.deliverablesChecklist) {
        if (doc.y > doc.page.height - 80) {
          doc.addPage();
        }
        const marker = item.checked ? '[x]' : '[ ]';
        const suffix = item.reqTitle
          ? `  (${item.reqTitle} · ${item.perspective})`
          : `  (${item.perspective})`;
        doc
          .font('Helvetica')
          .fontSize(9.5)
          .fillColor('#111827')
          .text(`${marker}  ${item.label}`, { continued: true, lineGap: 2 })
          .fillColor('#6B7280')
          .fontSize(8.5)
          .text(suffix);
        doc.moveDown(0.2);
      }
    }

    doc.moveDown(1.2);
    doc
      .font('Helvetica-Oblique')
      .fontSize(8.5)
      .fillColor('#6B7280')
      .text('Compiled by BriefReady — The Adaptive Requirement Compiler.');

    doc.end();
  });
}
