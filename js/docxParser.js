// ============================================================================
// Cadence Clinical · Podium Protocol — Native Word (.docx) Inspector
// Extracts margin comments (<w:comment>), anchor quotes, tracked redlines
// (<w:ins>/<w:del>), [TBD] placeholders, body sections & SoA tables directly
// in the browser via DecompressionStream('deflate-raw') — zero dependencies.
// ============================================================================

window.PP_DOCX = (function () {
  async function inflateRaw(compressedBytes) {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const reader = ds.readable.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return out;
  }

  async function unzipEntries(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);
    let eocdPos = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos < 0) throw new Error('File is not a valid .docx archive.');

    const totalEntries = view.getUint16(eocdPos + 10, true);
    const cdOffset = view.getUint32(eocdPos + 16, true);
    const decoder = new TextDecoder('utf-8');
    const entries = {};
    let ptr = cdOffset;

    for (let e = 0; e < totalEntries; e++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const compression = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);
      const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;

      if (!name.startsWith('word/')) continue;
      if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;
      const lfNameLen = view.getUint16(localHeaderOffset + 26, true);
      const lfExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + lfNameLen + lfExtraLen;
      const slice = bytes.subarray(dataStart, dataStart + compSize);

      if (compression === 0) {
        entries[name] = decoder.decode(slice);
      } else if (compression === 8) {
        const inflated = await inflateRaw(slice);
        entries[name] = decoder.decode(inflated);
      }
    }
    return entries;
  }

  function getAttr(el, localName) {
    if (!el || !el.attributes) return '';
    for (let i = 0; i < el.attributes.length; i++) {
      const a = el.attributes[i];
      if (a.localName === localName || a.name === `w:${localName}` || a.name === localName) {
        return a.value || '';
      }
    }
    return '';
  }

  function textOf(el) {
    if (!el) return '';
    return (el.textContent || '').replace(/\s+/g, ' ').trim();
  }

  async function parseDocxFile(file) {
    const buf = await file.arrayBuffer();
    const entries = await unzipEntries(buf);
    const docXmlStr = entries['word/document.xml'];
    if (!docXmlStr) throw new Error(`Could not locate word/document.xml inside "${file.name}".`);

    const parser = new DOMParser();
    const docDom = parser.parseFromString(docXmlStr, 'application/xml');

    // 1. Parse word/comments.xml if present
    const commentsById = {};
    const commentsXmlStr = entries['word/comments.xml'];
    if (commentsXmlStr) {
      const cDom = parser.parseFromString(commentsXmlStr, 'application/xml');
      const commentNodes = Array.from(cDom.getElementsByTagName('*')).filter((n) => n.localName === 'comment');
      commentNodes.forEach((cNode) => {
        const cid = getAttr(cNode, 'id');
        const author = getAttr(cNode, 'author') || 'Reviewer';
        const date = getAttr(cNode, 'date') || '';
        const body = textOf(cNode);
        if (cid && body) {
          commentsById[cid] = {
            id: cid,
            author,
            date,
            commentText: body,
            section: 'General Protocol',
            anchorQuote: '',
            sourceFile: file.name
          };
        }
      });
    }

    // 2. Walk paragraphs & tables in word/document.xml to map sections, comment anchors, redlines, [TBD]s & SoA tables
    const bodyEl = Array.from(docDom.getElementsByTagName('*')).find((n) => n.localName === 'body') || docDom.documentElement;
    let currentSection = 'Synopsis / Front Matter';
    const sections = [];
    const redlines = [];
    const tbdItems = [];
    const tables = [];

    const children = Array.from(bodyEl.children || []);
    children.forEach((node) => {
      if (node.localName === 'p') {
        const pText = textOf(node);
        // Check heading style
        const pStyle = Array.from(node.getElementsByTagName('*')).find((n) => n.localName === 'pStyle');
        const styleVal = pStyle ? getAttr(pStyle, 'val') : '';
        const looksLikeHeading =
          /^Heading[1-4]$/i.test(styleVal) ||
          /^\d+(\.\d+){0,2}\s+[A-Z][A-Za-z\s,&/-]{3,65}$/.test(pText);

        if (looksLikeHeading && pText.length < 110) {
          currentSection = pText;
          sections.push({ heading: currentSection, content: '' });
        } else if (pText) {
          if (sections.length === 0) sections.push({ heading: currentSection, content: '' });
          sections[sections.length - 1].content += (sections[sections.length - 1].content ? '\n' : '') + pText;
        }

        // Map commentRangeStart inside this paragraph
        Array.from(node.getElementsByTagName('*')).forEach((sub) => {
          if (sub.localName === 'commentRangeStart' || sub.localName === 'commentReference') {
            const cid = getAttr(sub, 'id');
            if (cid && commentsById[cid]) {
              commentsById[cid].section = currentSection;
              if (!commentsById[cid].anchorQuote && pText) {
                commentsById[cid].anchorQuote = pText.slice(0, 220);
              }
            }
          } else if (sub.localName === 'ins') {
            const insTxt = textOf(sub);
            if (insTxt && insTxt.length > 3) {
              redlines.push({
                type: 'insertion',
                author: getAttr(sub, 'author') || 'Reviewer',
                text: insTxt.slice(0, 200),
                context: pText.slice(0, 220),
                section: currentSection,
                sourceFile: file.name
              });
            }
          } else if (sub.localName === 'del') {
            const delTxt = textOf(sub);
            if (delTxt && delTxt.length > 3) {
              redlines.push({
                type: 'deletion',
                author: getAttr(sub, 'author') || 'Reviewer',
                text: delTxt.slice(0, 200),
                context: pText.slice(0, 220),
                section: currentSection,
                sourceFile: file.name
              });
            }
          }
        });

        // Detect [TBD], [Confirm ...], [XX] placeholders
        const bracketMatches = pText.match(/\[(?:TBD|TBC|Confirm[^\]]*|XX[^\]]*|\?+[^\]]*)\]/gi);
        if (bracketMatches) {
          bracketMatches.forEach((m) => {
            tbdItems.push({
              placeholder: m,
              section: currentSection,
              context: pText.slice(0, 220),
              sourceFile: file.name
            });
          });
        }
      } else if (node.localName === 'tbl') {
        const trNodes = Array.from(node.children || []).filter((n) => n.localName === 'tr');
        const grid = trNodes.map((tr) =>
          Array.from(tr.children || [])
            .filter((n) => n.localName === 'tc')
            .map((tc) => textOf(tc))
        );
        if (grid.length >= 2) {
          tables.push({
            section: currentSection,
            headers: grid[0],
            rows: grid.slice(1, 45)
          });
        }
      }
    });

    return {
      fileName: file.name,
      comments: Object.values(commentsById),
      redlines: redlines.slice(0, 80),
      tbdItems: tbdItems.slice(0, 60),
      sections: sections.slice(0, 40),
      tables: tables.slice(0, 10)
    };
  }

  function inferOwnerFromSectionOrText(section, text) {
    const s = `${section} ${text}`.toLowerCase();
    if (/power|sample size|alpha|strat|itt|hazard|interim|stat/.test(s)) return 'Biostatistics';
    if (/ae|sae|toxicity|dlt|stopping|washout|qt|safety|contracep/.test(s)) return 'Safety / PV';
    if (/fda|ema|ind|cta|ich|pediatric|orphan|regulatory/.test(s)) return 'Regulatory';
    if (/pharmacy|storage|-80|stability|vial|formulation|cmc|imp/.test(s)) return 'CMC / Pharmacy';
    if (/visit window|burden|kit|site|feasib|recruitment|screen|soa/.test(s)) return 'Clinical Operations';
    return 'Medical Monitor';
  }

  function buildLocalDecisionsFromParsedFiles(parsedFiles, defaultDueDate) {
    const out = [];
    let seq = 1;
    parsedFiles.forEach((pf) => {
      pf.comments.forEach((c) => {
        const ownerRole = inferOwnerFromSectionOrText(c.section, c.commentText);
        out.push({
          id: 'dec-docx-' + Date.now().toString(36) + '-' + (seq++),
          title: c.commentText.length > 88 ? c.commentText.slice(0, 85) + '…' : c.commentText,
          section: c.section || 'Protocol Draft',
          category: /incl|excl|elig/i.test(c.section) ? 'Eligibility' : (/schedule|soa|visit/i.test(c.section) ? 'Schedule of Activities' : 'Protocol Design'),
          priority: /\b(must|critical|block|contradict|fda|hold)\b/i.test(c.commentText) ? 'critical' : 'high',
          ownerRole,
          ownerName: '',
          ownerEmail: '',
          dueDate: defaultDueDate,
          status: 'open',
          conflictSummary: `${c.author} flagged on "${c.anchorQuote || c.section}" (${pf.fileName})`,
          sourceComments: [`${c.author} (${pf.fileName}): "${c.commentText}"`],
          optionA: 'Adopt reviewer recommendation and update protocol text + SoA',
          optionB: 'Retain current draft wording and document scientific justification',
          aiRecommendation: 'Run "✨ AI Cluster & Recommend" above to synthesize overlapping comments across reviewers and generate precedent-backed tradeoffs.',
          recommendedChoice: 'optionA',
          ruling: null
        });
      });

      pf.tbdItems.forEach((t) => {
        out.push({
          id: 'dec-tbd-' + Date.now().toString(36) + '-' + (seq++),
          title: `Resolve placeholder ${t.placeholder} in ${t.section}`,
          section: t.section,
          category: 'Unresolved [TBD]',
          priority: 'high',
          ownerRole: inferOwnerFromSectionOrText(t.section, t.context),
          ownerName: '',
          ownerEmail: '',
          dueDate: defaultDueDate,
          status: 'open',
          conflictSummary: `Unresolved bracketed placeholder in ${pf.fileName}: "${t.context}"`,
          sourceComments: [`Inline Placeholder (${pf.fileName}): ${t.context}`],
          optionA: 'Lock exact numeric/clinical value prior to final QC',
          optionB: 'Defer to Operational Manual if permitted by ICH M11',
          aiRecommendation: 'All [TBD] placeholders must be resolved before Final Protocol Lock.',
          recommendedChoice: 'optionA',
          ruling: null
        });
      });
    });
    return out;
  }

  return {
    parseDocxFile,
    buildLocalDecisionsFromParsedFiles
  };
})();
