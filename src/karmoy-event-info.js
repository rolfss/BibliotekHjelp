// Extract only visitor-facing fields from Sanity Portable Text. No HTML is produced.
const languages = ['nb', 'nn', 'en'];
export const unavailableProgramHost = 'bibliotek.karmoy.kommune.no';
const bookingWords = /billett|påmeld|meld(?:e)? (?:deg|dere) p[åa]|reserver(?:e)? (?:en )?plass|registr(?:er|ering|ation)|bestill|ticket|sign[ -]?up|book(?:ing| your| a place)/iu;
const admission = /gratis|inngang(?:spris|sbillett)?|koster|kostar|\bpris\b|\d+\s*(?:kr\b|kroner|,-)|begrenset (?:med |antall )?plasser|fullboket|uts[oe]lgt|utsolgt|free (?:admission|entry)/iu;
const logistics = /(?:ta med|husk|treng(?:er)? (?:ikke |ikkje )?|forberedelse|servering|server[et]|servert|aldersgrens|[0-9]+\.?(?:\s*[-–]\s*[0-9]+\.?)?\s*(?:klasse|år)|åpent for|hent(?:es|ing)|kan lever[ea]s|førstemann|tilrettelagt|oppmøte|møt opp|inngang fra|vi møtes|vi møtest|klokka|klokken|\bkl\.?\s*\d|opening hours|bring |meet at )/iu;
const bookingHost = /(?:^|\.)(?:ticketco\.events|hoopla\.no|tikkio\.com|ticketmaster\.no|billetto\.no)$/i;
const hidden = /[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g;
const normalize = str => str.replace(hidden, '').replace(/\s+/g, ' ').trim();
const short = (str, max) => str.length <= max ? str : str.slice(0, max - 1).replace(/\s+\S*$/, '').trimEnd() + '…';
function localized(value) {
  if (typeof value === 'string' || Array.isArray(value)) return value;
  for (const lang of languages) if (value?.[lang] != null) return value[lang];
}
function bookingHref(raw) {
  if (typeof raw !== 'string' || raw.length > 2000 || /[\s\\\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(raw)) return '';
  if (/^mailto:[\w.+%-]+@[\w.-]+\.[A-Za-z]{2,}$/i.test(raw) && !raw.includes('%')) return raw;
  if (/^tel:\+?\d[\d-]{5,16}\d$/i.test(raw)) return raw;
  if (!/^https:\/\//i.test(raw)) return '';
  try {
    const url = new URL(raw);
    if (url.hostname.replace(/\.$/,'') === unavailableProgramHost || url.username || url.password || url.port || !/^(?:[a-z\d-]+\.)+[a-z]{2,}$/i.test(url.hostname) ||
      /\.(?:local|localhost|internal|home|test|invalid)$/i.test(url.hostname)) return '';
    return url.href;
  } catch { return ''; }
}
function isBookingLink(label, href, context) {
  if (bookingHost.test(new URL(href).hostname) || (!/^https?:/i.test(label) && bookingWords.test(label))) return true;
  const generic = /^(?:her|lenk[ea](?:n)?|klikk her|trykk her|meld på|here|click here|https?:\/\/\S+|\S+@\S+)$/iu;
  return generic.test(label) && bookingWords.test(context);
}
function addLink(links, label, href, context) {
  const safe = bookingHref(href);
  if (!safe || links.length >= 3 || links.some(link => link.href === safe) || !isBookingLink(label,safe,context)) return;
  const readable = /^(?:her|lenk[ea](?:n)?|klikk her|trykk her|here|click here|https?:)/iu.test(label) ?
    (/billett|ticket/iu.test(context + ' ' + safe) ? 'Billetter' : 'Påmelding') : label;
  links.push({label:short(readable, 90),href:safe});
}

export function eventInfo(record, occurrence = {}) {
  const rawTeaser = localized(occurrence?.teaser) ?? localized(record?.teaser);
  const summary = typeof rawTeaser === 'string' ? short(normalize(rawTeaser), 260) : '';
  const blocks = localized(occurrence?.body) ?? localized(record?.body);
  const paragraphs = new Map(), infoLinks = [];
  for (const block of Array.isArray(blocks) ? blocks.slice(0,50) : []) {
    if (block?._type !== 'block' || !Array.isArray(block.children)) continue;
    const spans = block.children.slice(0,160).filter(s => s?._type === 'span' && typeof s.text === 'string');
    const chunk = spans.map(s => s.text).join('');
    const defs = new Map((Array.isArray(block.markDefs) ? block.markDefs : [])
      .filter(m => m?._type === 'link' && typeof m._key === 'string').map(m => [m._key,m.href]));
    let preceding = '';
    for (const span of spans) {
      if (Array.isArray(span.marks)) for (const mark of span.marks) {
        if (defs.has(mark)) addLink(infoLinks,normalize(span.text),defs.get(mark),normalize(preceding.slice(-110) + ' ' + span.text));
      }
      preceding += span.text;
    }
    for (const line of chunk.split(/\n+/)) {
      const clean = normalize(line);
      if (!clean) continue;
      for (const match of clean.matchAll(/https:\/\/[^\s<>"']+/g)) {
        const href = match[0].replace(/[).,;:!]+$/u, '');
        addLink(infoLinks,href,href,clean.slice(Math.max(0, match.index - 100), match.index));
      }
      // URLs are shown as labelled links, never as tracking strings in the description.
      const prose = clean.replace(/https?:\/\/[^\s<>"']+/gi, '').replace(/[\s:;-]+$/u, '').trim();
      if (!prose || prose === summary) continue;
      const priority = bookingWords.test(prose) || admission.test(prose) ? 2 : logistics.test(prose) ? 1 : 0;
      if (priority && !paragraphs.has(prose)) paragraphs.set(prose,{order:paragraphs.size,priority,text:short(prose,440)});
    }
  }
  const chosen = [...paragraphs.values()].sort((a,b)=>b.priority-a.priority || a.order-b.order).slice(0,3);
  return {summary,practicalInfo:chosen.sort((a,b)=>a.order-b.order).map(p=>p.text),infoLinks};
}
