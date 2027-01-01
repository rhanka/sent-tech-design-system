import assert from 'node:assert/strict';

// The digests lock what a drawing looks like, not that its cards match.
// Cards of one level share a box and the type size of every slot they fill.
// These scenes hold it across levels too, so compare all the visible cards.
export function assertEqualCards(key, cards) {
  const slots = ['width', 'height', 'kicker', 'title', 'body', 'footer'];
  for (const slot of slots) {
    const sizes = new Map(cards.filter(card => card[slot] !== undefined).map(card => [card[slot], card.entity]));
    assert.ok(sizes.size <= 1, key + ' cards of one level are equal: ' + slot + ' '
      + [...sizes].map(([size, entity]) => size + ' on ' + entity).join(', '));
  }
}

// Independent of the gallery recorder. Pairs are [centred targets, maximum
// route / Manhattan distance], measured separately at each width and fold.
const references = {
  'request-1440-folded': [2, 1],
  'request-1440-open': [6, 1.153],
  'request-390-folded': [2, 1],
  'request-390-open': [6, 1.338],
  'compact-1440-folded': [2, 1],
  'compact-1440-open': [6, 1.179],
  'compact-390-folded': [2, 1],
  'compact-390-open': [6, 1.387],
  'styles-1440-folded': [2, 1.540],
  'styles-1440-open': [4, 1],
  'styles-390-folded': [2, 1.540],
  'styles-390-open': [4, 1.208],
  'emphasis-1440-folded': [2, 1.708],
  'emphasis-1440-open': [4, 1],
  'emphasis-390-folded': [2, 1.708],
  'emphasis-390-open': [4, 1.218],
  'governance-1440-folded': [3, 1.287],
  'governance-1440-open': [10, 1.257],
  'governance-390-folded': [3, 1.287],
  'governance-390-open': [10, 1.191],
  'lab-1440-folded': [4, 1],
  'lab-1440-open': [22, 1.859],
  'lab-390-folded': [4, 1],
  'lab-390-open': [25, 1.337],
};

export function assertDocks(key, count) {
  assert.equal(count, references[key][0], key + ' centred destinations');
}

export function assertDetour(key, ratio) {
  // Half a unit in the last recorded decimal covers rounding only.
  const max = references[key][1] + 0.0005;
  assert.ok(ratio <= max, key + ' detour ' + ratio + ' exceeds ' + max);
}
