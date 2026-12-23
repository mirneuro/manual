// The manual does not use long dashes (— and spaced –). These helpers turn one into the punctuation the sentence
// needs: a colon after a label or in a title, a comma before a connecting word or around an aside, a full stop
// before a new instruction. Number ranges like 2–6 stay. Used on everything the AI writes for the manual.
// (Files starting with "_" are not routes.)

const DASH = /\s*(?:—|\s–\s|\s-{2,}\s)\s*/; // a long dash, or a spaced short dash / double hyphen used as one
const DASH_G = new RegExp(DASH.source, 'g');

// the next words join the sentence: comma
const CONNECT = /^(but|and|or|nor|so|yet|not|which|who|whose|where|when|while|whether|including|especially|even|because|since|unless|until|although|though|as|if|than|then|otherwise|plus|e\.g\.|i\.e\.|such|for example|like|typically|usually|often|mostly|mainly|only|just|both|either|neither|with|without|per|via|through|from|to|by|at|in|on|of|before|after|within|once|each|every|all|any|no|none|regardless|whichever|whatever|meaning|ideally|preferably|likely|possibly|probably|sometimes)\b/;
// the next words start a new instruction: full stop
const COMMAND = /^(do|don't|do not|never|always|ask|confirm|verify|check|update|call|notify|track|document|send|fax|use|make|keep|follow|contact|review|ensure|schedule|submit|print|enter|add|let|tell|give|get|place|route|escalate|wait|hold|note|see|go|take|request|attach|obtain|mark|flag|report|record|complete|sign|scan|file|remember|read|inform|advise|explain|stop|avoid|leave|offer|remind|refer|reach|treat|look|find|open|click|select|choose|type|write|upload|save|close|print|pull|bring|move|start|stay|be|reload|refresh|untick|tick|share|please|copy|paste|press|turn|switch|this|that|these|those|it|they|we|you|he|she|there|otherwise|if)\b/i;

// the left side is only the opening of a sentence, so what follows completes it: comma
const OPENER = /^\W*(if|when|whenever|once|unless|while|after|before|during|until|for)\b/i;

const words = (t) => (String(t).trim().match(/\S+/g) || []).length;
const cap = (t) => t.replace(/^(\W*)(\p{Ll})/u, (m, a, b) => a + b.toUpperCase());

/**
 * One piece of text (no HTML tags) without long dashes.
 * opts.title: it is a heading or a label (each dash becomes a colon, or " · " if there is one already).
 * opts.empty: what a text that is only a dash becomes (default "N/A").
 */
export function undashText(text, opts = {}) {
  // a range written with spaces stays a range: "$100 – $50,000" → "$100–$50,000", "8 AM – 5 PM" → "8 AM–5 PM"
  const s = String(text ?? '').replace(/(\d(?:\s?(?:%|[ap]\.?m\.?|mg|mcg|mL))?)\s+–\s+(?=[$~<>≤≥]?\d)/gi, '$1–');
  if (!/—|\s–\s|\s-{2,}\s/.test(s)) return s;
  if (/^\s*[—–]\s*$/.test(s)) return s.replace(/[—–]/, opts.empty ?? 'N/A');
  const parts = s.split(DASH_G);
  const endSpace = /(?:—|–|-{2,})\s+$/.test(s) ? ' ' : ''; // "Call — <b>555</b>": keep the space before the tag
  // "text — a short aside — text": both dashes become commas
  const aside = !opts.title && parts.length === 3 && parts[0].trim() && parts[2].trim() &&
    !/[.!?:]$/.test(parts[1].trim()) && words(parts[1]) <= 25 && /^\s*\p{Ll}/u.test(parts[2]);
  let out = parts[0];
  for (let k = 1; k < parts.length; k++) {
    let right = parts[k];
    const left = out;
    if (!left.trim()) { out = left + right.trimStart(); continue; } // a dash at the start: dropped
    if (!right.trim()) { out = left.trimEnd() + (/[:.!?]$/.test(left.trim()) ? '' : ':') + endSpace; continue; }
    const sentence = left.split(/[.!?;]\s/).pop(); // the left side, from the start of its sentence
    const r = right.trimStart();
    let joint;
    if (opts.title) joint = /:/.test(sentence) ? ' · ' : ': ';
    else if (aside) joint = ', ';
    else if (/[.!?]$/.test(left.trim())) joint = ' ';
    else if (CONNECT.test(r) || /^Not\b/.test(r)) joint = ', ';
    else if (/\([^)]*$/.test(sentence)) joint = /:/.test(sentence) ? ', ' : ': '; // inside brackets
    else if (/^\p{Ll}/u.test(r) && OPENER.test(sentence) && !/,/.test(sentence.replace(/\([^)]*\)/g, ''))) joint = ', '; // "If it is denied — call"
    else if (/:/.test(sentence)) joint = ', ';
    else if (words(sentence) <= 5) joint = ': ';
    else if (COMMAND.test(r) && /^\p{Ll}/u.test(r)) { joint = '. '; right = cap(r); }
    else joint = ': ';
    out = left.replace(/\s+$/, '') + joint + right.trimStart();
  }
  return out;
}

const TITLE_TAGS = /^(title|h[1-6]|option|button|th|label|summary|legend)$/i;
const TITLE_CLASS = /\b(at|sub-title|sub-hd|ovc-t|ovc-d|tile-t|hdr-title|badge|tag|chip|cl-lbl|ic-title|ch-t|ch-s)\b/;

/**
 * HTML without long dashes in its text. Tags and attributes are kept, except title/alt/placeholder/aria-label
 * texts; <script> and <style> are left alone (use undashText on the strings inside them).
 * A text right after a closing </strong> or </b> that starts with a dash gets a colon: "<b>Fax</b>: 555".
 */
export function undashHtml(html) {
  const s = String(html ?? '');
  if (!/—|\s–\s/.test(s)) return s;
  const out = [];
  const stack = [];
  const re = /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>|<\/?[a-zA-Z][^>]*>/g;
  let last = 0;
  let prevTag = '';
  let m;
  const text = (t) => {
    if (!/—|\s–\s/.test(t)) return t;
    const title = stack.some((e) => TITLE_TAGS.test(e.tag) || TITLE_CLASS.test(e.cls));
    // a dash at the very start, right after a bold label: "<strong>Fax</strong> — 555" → "<strong>Fax</strong>: 555"
    if (/^\s*[—–]\s*$/.test(t) && /^<\/(strong|b|em|span|a|code)>$/i.test(prevTag)) return title ? ' · ' : ': ';
    if (/^\s*[—–]\s*\S/.test(t) && /^<\/(strong|b|em|span|a|code)>$/i.test(prevTag)) {
      const rest = t.replace(/^\s*[—–]\s*/, '');
      const pair = rest.split(DASH_G);
      // "<b>Label</b> — an aside — the rest": commas around the aside
      if (!title && pair.length === 2 && words(pair[0]) <= 14 && pair[1].trim()) return ', ' + pair[0].trim() + ', ' + pair[1].trimStart();
      return (title ? ' · ' : ': ') + undashText(rest, { title });
    }
    return undashText(t, { title });
  };
  while ((m = re.exec(s))) {
    out.push(text(s.slice(last, m.index)));
    let tag = m[0];
    if (tag.startsWith('<!--')) {
      tag = tag.replace(/\s*—\s*/g, ': ');
    } else if (!m[1]) {
      const name = (/^<\/?([a-zA-Z0-9]+)/.exec(tag) || [])[1]?.toLowerCase() || '';
      tag = tag.replace(/\b(title|alt|placeholder|aria-label)="([^"]*)"/g, (x, a, v) => `${a}="${undashText(v, { title: true })}"`);
      if (tag.startsWith('</')) {
        const i = stack.map((e) => e.tag).lastIndexOf(name);
        if (i >= 0) stack.length = i;
      } else if (!/\/>$/.test(tag) && !/^(br|hr|img|input|meta|link|col|wbr|source|area|base|embed|param|track)$/.test(name)) {
        stack.push({ tag: name, cls: (/\bclass="([^"]*)"/.exec(tag) || [])[1] || '' });
      }
      prevTag = tag.startsWith('</') ? `</${name}>` : '';
      out.push(tag);
      last = re.lastIndex;
      continue;
    }
    prevTag = '';
    out.push(tag);
    last = re.lastIndex;
  }
  out.push(text(s.slice(last)));
  return out.join('');
}
