// Which of Roy's real Mac clips app/media-real.json lists. Their .mov sources are gitignored,
// so a machine without them must not drop clips encoded elsewhere: an id stays listed while
// its encoded mp4 exists. `order` is every id that can have a real clip, in manifest order.
export function mergeRealIds(order, previous, encodedNow, hasEncoded) {
  return order.filter(id => encodedNow.includes(id) || (previous.includes(id) && hasEncoded(id)));
}
