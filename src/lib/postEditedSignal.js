// Cross-screen signal: the edit screen marks a post as edited after a save,
// and the post screen underneath reloads it when it regains focus -- so the
// author sees the new version the moment they come back, not the old one.

const edited = new Set();

export function markPostEdited(id) {
  if (id) edited.add(String(id));
}

// Whether this post was edited since the last check; clears the mark.
export function consumePostEdited(id) {
  return edited.delete(String(id));
}
