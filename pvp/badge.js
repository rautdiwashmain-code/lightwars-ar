// The picture a player may choose to show the others in one match. Kept in memory only, checked on every phone.
const PART = 12000; // characters. One message to another phone may not pass 16 KB
export const MAX_BADGE = 60000;

/** A small picture as a data address, or null for anything else. */
export function cleanBadge(image) {
  return typeof image === 'string' && image.length <= MAX_BADGE && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(image) ? image : null;
}
/** Cut a picture into messages. null becomes one message that takes the picture away. */
export function badgeParts(image) {
  if (!image) return [{ i: 0, of: 0 }];
  const of = Math.ceil(image.length / PART);
  return Array.from({ length: of }, (_, i) => ({ i, of, part: image.slice(i * PART, (i + 1) * PART) }));
}
/** Collects the parts per player. take() returns undefined until a picture is complete, then the picture, or null for none. */
export class BadgeInbox {
  half = new Map();
  take(id, { i, of, part }) {
    if (of === 0) { this.half.delete(id); return null; }
    if (!Number.isInteger(of) || of < 0 || of > Math.ceil(MAX_BADGE / PART) || typeof part !== 'string' || part.length > PART) return undefined;
    const got = i === 0 ? [] : this.half.get(id);
    if (!got || i !== got.length) return undefined;
    got.push(part);
    this.half.set(id, got);
    if (got.length < of) return undefined;
    this.half.delete(id);
    return cleanBadge(got.join(''));
  }
}
