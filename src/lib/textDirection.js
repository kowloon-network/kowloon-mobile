// Right-to-left writing (Arabic, Hebrew, Persian, Urdu...) in what people
// write. The app's interface stays left-to-right; this only lines up a post,
// name or description written in a right-to-left script on the right, the
// way the web does with dir="auto" (see frontend index.css .user-content).
//
// The rule is the standard one (Unicode bidi P2): the first strong letter
// decides. Digits, punctuation, emoji and spaces don't count.

// Hebrew, Arabic, Syriac, Thaana, NKo, Samaritan, Mandaic, Arabic
// supplements and presentation forms.
const RTL = "֐-ࣿיִ-﷿ﹰ-﻿";
// Strong left-to-right letters: Latin, Greek, Cyrillic, Armenian, Indic and
// the rest of the BMP's letter blocks up to the RTL presentation forms.
const LTR = "A-Za-zÀ-ʸͰ-ϿЀ-֏ऀ-῿Ⰰ-﬜";
const FIRST_STRONG = new RegExp(`[${RTL}${LTR}]`);
const IS_RTL = new RegExp(`[${RTL}]`);

export function isRtl(text) {
  if (typeof text !== "string" || !text) return false;
  const m = FIRST_STRONG.exec(text);
  return !!m && IS_RTL.test(m[0]);
}

const RTL_STYLE = { writingDirection: "rtl", textAlign: "right" };

// Style to spread onto a <Text> showing user-written text:
//   <Text style={dirStyle(post.title)}>{post.title}</Text>
// Returns undefined for left-to-right text, so nothing changes there.
export function dirStyle(text) {
  return isRtl(text) ? RTL_STYLE : undefined;
}

const BLOCK_OPEN = /<(p|li|h[1-6]|blockquote|dd|dt|figcaption)(\s[^>]*)?>/gi;

// For post/reply HTML: give each paragraph whose own text is right-to-left a
// right alignment, paragraph by paragraph (an English post can quote an
// Arabic line and vice versa). Paragraphs that already carry a style are
// left alone.
export function markRtlBlocks(html) {
  if (typeof html !== "string" || !IS_RTL.test(html)) return html;
  // Bare text with no paragraphs (some summaries): wrap it whole.
  if (!new RegExp(BLOCK_OPEN.source, "i").test(html)) {
    return isRtl(html.replace(/<[^>]*>/g, " "))
      ? `<div style="text-align: right; direction: rtl">${html}</div>`
      : html;
  }
  return html.replace(BLOCK_OPEN, (tag, name, attrs = "", offset) => {
    if (/\sstyle=/i.test(attrs)) return tag;
    const close = html.indexOf(`</${name}`, offset + tag.length);
    const inner = html.slice(offset + tag.length, close === -1 ? undefined : close);
    if (!isRtl(inner.replace(/<[^>]*>/g, " "))) return tag;
    return `<${name}${attrs} style="text-align: right; direction: rtl">`;
  });
}
