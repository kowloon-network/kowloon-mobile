// Direction of what people write (posts, names, titles), separate from the
// interface direction (direction.js). A name or paragraph whose own direction
// differs from the interface's is lined up on its own side -- Arabic on the
// right in the English interface, English on the left in a right-to-left
// interface -- the way the web does with dir="auto" (see frontend index.css
// .user-content). Text that matches the interface needs nothing.
//
// The rule is the standard one (Unicode bidi P2): the first strong letter
// decides. Digits, punctuation, emoji and spaces don't count.

import { Platform } from "react-native";
import { IS_RTL as INTERFACE_RTL } from "./direction.js";

// Hebrew, Arabic, Syriac, Thaana, NKo, Samaritan, Mandaic, Arabic
// supplements and presentation forms.
const RTL = "\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF";
// Strong left-to-right letters: Latin, Greek, Cyrillic, Armenian, Indic and
// the rest of the BMP's letter blocks up to the RTL presentation forms.
const LTR = "A-Za-z\u00C0-\u02B8\u0370-\u03FF\u0400-\u058F\u0900-\u1FFF\u2C00-\uFB1C";
const FIRST_STRONG = new RegExp(`[${RTL}${LTR}]`);
const IS_RTL = new RegExp(`[${RTL}]`);

// "rtl" | "ltr" from the first strong letter, or null when there is none.
export function textDir(text) {
  if (typeof text !== "string" || !text) return null;
  const m = FIRST_STRONG.exec(text);
  if (!m) return null;
  return IS_RTL.test(m[0]) ? "rtl" : "ltr";
}

export function isRtl(text) {
  return textDir(text) === "rtl";
}

// The side opposite the interface's start. On native, textAlign "right" means
// the END of the interface (RN swaps left/right text alignment in a
// right-to-left layout), so it is "right" either way. The web preview
// (react-native-web) treats left/right as physical.
const OTHER_SIDE = Platform.OS === "web" && INTERFACE_RTL ? "left" : "right";

const STYLES = {
  rtl: { writingDirection: "rtl", textAlign: OTHER_SIDE },
  ltr: { writingDirection: "ltr", textAlign: OTHER_SIDE },
};

// Direction of `text` when it differs from the interface's, else null.
function againstInterface(text) {
  const d = textDir(text);
  return d && (d === "rtl") !== INTERFACE_RTL ? d : null;
}

// Style to spread onto a <Text> showing user-written text:
//   <Text style={dirStyle(post.title)}>{post.title}</Text>
// Returns undefined when the text runs the same way as the interface (always
// the case for English text in the English interface), so nothing changes.
export function dirStyle(text) {
  const d = againstInterface(text);
  return d ? STYLES[d] : undefined;
}

const BLOCK_OPEN = /<(p|li|h[1-6]|blockquote|dd|dt|figcaption)(\s[^>]*)?>/gi;
const blockStyle = (d) => `style="text-align: ${OTHER_SIDE}; direction: ${d}"`;
const plain = (html) => html.replace(/<[^>]*>/g, " ");

// For post/reply HTML: give each paragraph whose own direction differs from
// the interface's its own alignment, paragraph by paragraph (an English post
// can quote an Arabic line and vice versa). Paragraphs that already carry a
// style are left alone.
export function markRtlBlocks(html) {
  if (typeof html !== "string") return html;
  // Left-to-right interface: only right-to-left paragraphs need marking.
  if (!INTERFACE_RTL && !IS_RTL.test(html)) return html;
  // Bare text with no paragraphs (some summaries): wrap it whole.
  if (!new RegExp(BLOCK_OPEN.source, "i").test(html)) {
    const d = againstInterface(plain(html));
    return d ? `<div ${blockStyle(d)}>${html}</div>` : html;
  }
  return html.replace(BLOCK_OPEN, (tag, name, attrs = "", offset) => {
    if (/\sstyle=/i.test(attrs)) return tag;
    const close = html.indexOf(`</${name}`, offset + tag.length);
    const inner = html.slice(offset + tag.length, close === -1 ? undefined : close);
    const d = againstInterface(plain(inner));
    if (!d) return tag;
    return `<${name}${attrs} ${blockStyle(d)}>`;
  });
}
