// Optional public reading links. Registration always uses the organizer's own data.
import listings from './karmoy-listings.json' with {type:'json'};

const DAY = 86_400_000;
const page = /^https:\/\/altskjer\.no\/arrangement\/[1-9][0-9]{0,11}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isListingUrl(value) {
  return typeof value === 'string' && value.length <= 320 && page.test(value);
}

export function sameTitle(left, right) {
  const normalize = value => typeof value === 'string' ? value.normalize('NFC').replace(/\s+/gu,' ').trim() : '';
  const title = normalize(left);
  return Boolean(title) && title === normalize(right);
}

const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
export function sameStart(left, right) {
  if (dateOnly.test(left) || dateOnly.test(right)) return dateOnly.test(left) && left === right;
  return timestamp.test(left) && timestamp.test(right) && Date.parse(left) === Date.parse(right);
}

export function verifiedListing(event, record, now) {
  if (!event || !record || event.id !== record.id || !isListingUrl(record.url) ||
      !sameTitle(event.title,record.title) || !sameStart(event.start,record.start) ||
      event.status !== record.status) return null;
  const verified = Date.parse(record.verifiedAt);
  const end = Date.parse(event.end || event.start);
  if (!Number.isFinite(verified) || !Number.isFinite(end) || !Number.isFinite(now) ||
      now < verified || now - verified > 30 * DAY || now - end > 7 * DAY) return null;
  return record.url;
}

export function alternateListing(event) {
  if (!event || !Object.hasOwn(listings,event.id)) return null;
  return verifiedListing(event,listings[event.id],Date.now());
}
