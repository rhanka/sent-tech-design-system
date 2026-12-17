import { describe, expect, it } from 'vitest';
import {
  HOVER_PAYLOAD_MAX_UTF8_BYTES,
  hoverForFromDocument,
  hoverPayloadBytes,
  looksLikeExplorerId,
  trimHoverPayload,
  utf8ByteLength,
  validateHoverPayload,
  type HoverPayload,
  type HoverPayloadInput,
  type HoverProperty
} from '../../src/presentation/hover.js';

/**
 * DS-1 of design §1.E: the 2048-byte cap, the code-point-safe trimmer, the
 * canonical bytes and the "no identifier-shaped value" rule.
 *
 * The fuzz corpus is built by a seeded linear congruential generator, never by
 * `Math.random`, so a failure is reproducible from the test name alone.
 */
const hasLoneSurrogate = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return true;
  }
  return false;
};

/** Deterministic 32-bit LCG: reproducible corpora, no ambient randomness. */
const lcg = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
};

/** Astral planes, combining marks, an RTL run and a ZWJ emoji sequence. */
const GLYPHS: readonly string[] = [
  'a',
  'Z',
  ' ',
  '-',
  'é',
  'e\u0301',
  'שלום',
  '漢字',
  '𝒳',
  '𐐷',
  '🧬',
  '👩🏽‍💻',
  '\u{1F1EB}\u{1F1F7}',
  '"',
  '\\',
  '\n'
];

const randomText = (next: () => number, length: number): string => {
  let text = '';
  for (let index = 0; index < length; index += 1) {
    text += GLYPHS[Math.floor(next() * GLYPHS.length)] ?? 'a';
  }
  return text;
};

const properties = (count: number, value: string = 'padding value'): readonly HoverProperty[] =>
  Array.from({ length: count }, (_, index) => ({ label: `Property ${index + 1}`, value }));

describe('hover payload bytes (DS-1)', () => {
  it('should count UTF-8 bytes by code point, astral planes included', () => {
    expect(utf8ByteLength('')).toBe(0);
    expect(utf8ByteLength('abc')).toBe(3);
    expect(utf8ByteLength('é')).toBe(2);
    expect(utf8ByteLength('漢')).toBe(3);
    expect(utf8ByteLength('𝒳')).toBe(4);
    expect(utf8ByteLength('🧬🧬')).toBe(8);
    // A lone surrogate is not a character: it counts as the 3 bytes of the
    // replacement a real encoder emits, never as a 1-byte ASCII unit.
    expect(utf8ByteLength('\ud800')).toBe(3);
  });

  it('should pin the golden bytes of a small payload (canonical key order)', () => {
    const payload: HoverPayload = {
      described: true,
      title: 'Order history',
      excerpt: 'Deprecated variant, see the successor.',
      properties: [
        { label: 'Domain', value: 'Finance' },
        { label: 'Owner', value: 'Data governance office' }
      ],
      provenance: 'Registry X · §4.2',
      truncated: false
    };
    // Sorted keys, no whitespace: the byte count is a function of the content
    // alone, so this literal must never change without a contract change.
    // 212 characters, and `·` and `§` are two bytes each in UTF-8.
    expect(hoverPayloadBytes(payload)).toBe(214);
    expect(trimHoverPayload(payload)).toEqual(payload);
    expect(trimHoverPayload(payload).truncated).toBe(false);
  });
});

describe('trimHoverPayload (DS-1: 2048 UTF-8 bytes, code-point safe)', () => {
  it('should drop trailing property rows first and never split a row', () => {
    const input: HoverPayloadInput = {
      title: 'A title that stays',
      excerpt: 'An excerpt that stays too.',
      properties: properties(120, 'a value long enough to matter'),
      provenance: 'Registry X · §4.2'
    };
    expect(hoverPayloadBytes(input)).toBeGreaterThan(HOVER_PAYLOAD_MAX_UTF8_BYTES);
    const trimmed = trimHoverPayload(input);
    expect(hoverPayloadBytes(trimmed)).toBeLessThanOrEqual(HOVER_PAYLOAD_MAX_UTF8_BYTES);
    expect(trimmed.truncated).toBe(true);
    // Rows survive whole: the kept ones are a prefix of the input's rows.
    expect(trimmed.properties.length).toBeLessThan(120);
    expect(trimmed.properties).toEqual(input.properties?.slice(0, trimmed.properties.length));
    // Excerpt and title are untouched while rows alone can pay the bill.
    expect(trimmed.excerpt).toBe(input.excerpt);
    expect(trimmed.title).toBe(input.title);
    expect(trimmed.provenance).toBe(input.provenance);
  });

  it('should shorten the excerpt, then the title, and never the provenance', () => {
    const input: HoverPayloadInput = {
      title: 'x'.repeat(400),
      excerpt: 'y'.repeat(4000),
      properties: [],
      provenance: 'z'.repeat(120)
    };
    const trimmed = trimHoverPayload(input);
    expect(hoverPayloadBytes(trimmed)).toBeLessThanOrEqual(HOVER_PAYLOAD_MAX_UTF8_BYTES);
    expect(trimmed.truncated).toBe(true);
    expect(trimmed.provenance).toBe(input.provenance);
    expect(trimmed.excerpt?.length).toBeLessThan(4000);
    // The excerpt alone could have paid the bill, so the title is intact.
    expect(trimmed.title).toBe(input.title);
    // Maximality: one more excerpt code point would bust the cap.
    if (trimmed.excerpt !== undefined) {
      expect(
        hoverPayloadBytes({ ...trimmed, excerpt: `${trimmed.excerpt}y` })
      ).toBeGreaterThan(HOVER_PAYLOAD_MAX_UTF8_BYTES);
    }
  });

  it('should shorten the title by whole code points when the excerpt is gone', () => {
    const input: HoverPayloadInput = {
      title: '𝒳'.repeat(3000),
      properties: [],
      provenance: 'Registry X'
    };
    const trimmed = trimHoverPayload(input);
    expect(hoverPayloadBytes(trimmed)).toBeLessThanOrEqual(HOVER_PAYLOAD_MAX_UTF8_BYTES);
    expect(trimmed.truncated).toBe(true);
    expect(trimmed.excerpt).toBeUndefined();
    expect(hasLoneSurrogate(trimmed.title)).toBe(false);
    expect(Array.from(trimmed.title).every((glyph) => glyph === '𝒳')).toBe(true);
  });

  it('should keep a payload invalid when the mandatory remainder alone busts the cap', () => {
    const input: HoverPayloadInput = {
      title: 'Title',
      properties: [],
      provenance: 'p'.repeat(HOVER_PAYLOAD_MAX_UTF8_BYTES + 10)
    };
    const trimmed = trimHoverPayload(input);
    // The trimmer does not lie: it never touches provenance, so the result is
    // over the cap and the validator is what reports it.
    expect(trimmed.provenance).toBe(input.provenance);
    expect(validateHoverPayload(trimmed)).toBe(false);
  });

  it('should never exceed the cap under a fuzzed Unicode corpus (astral included)', () => {
    const next = lcg(20260101);
    for (let iteration = 0; iteration < 200; iteration += 1) {
      const input: HoverPayloadInput = {
        title: randomText(next, 1 + Math.floor(next() * 40)),
        ...(next() > 0.2 ? { excerpt: randomText(next, Math.floor(next() * 1200)) } : {}),
        properties: properties(Math.floor(next() * 30), randomText(next, 20)),
        ...(next() > 0.5 ? { provenance: randomText(next, Math.floor(next() * 40)) } : {})
      };
      const trimmed = trimHoverPayload(input);
      // The cap is only promised when the untrimmable remainder fits.
      const remainder = hoverPayloadBytes({
        title: 'x',
        properties: [],
        ...(input.provenance === undefined ? {} : { provenance: input.provenance })
      });
      if (remainder <= HOVER_PAYLOAD_MAX_UTF8_BYTES) {
        expect(hoverPayloadBytes(trimmed), `iteration ${iteration}`).toBeLessThanOrEqual(
          HOVER_PAYLOAD_MAX_UTF8_BYTES
        );
      }
      // Code-point cuts never introduce a lone surrogate…
      expect(hasLoneSurrogate(trimmed.title), `iteration ${iteration}`).toBe(false);
      if (trimmed.excerpt !== undefined) {
        expect(hasLoneSurrogate(trimmed.excerpt), `iteration ${iteration}`).toBe(false);
      }
      // …and they are deterministic.
      expect(trimHoverPayload(input)).toEqual(trimmed);
    }
  });

  it('should pin the golden trimmed output of an astral excerpt', () => {
    const trimmed = trimHoverPayload({
      title: 'Glyph row',
      excerpt: '𝒳'.repeat(600),
      properties: [{ label: 'Domain', value: 'Finance' }],
      provenance: 'Registry X · §4.2'
    });
    // The single property row pays first, whole…
    expect(trimmed.truncated).toBe(true);
    expect(trimmed.title).toBe('Glyph row');
    expect(trimmed.properties).toHaveLength(0);
    // …then the excerpt is cut to a whole count of 4-byte code points: the
    // prefix is always complete 𝒳, never a half pair. The measured
    // serialisation excludes the `described`/`truncated` flags; the remaining
    // members cost 85 bytes, so 490 glyphs fit (2045 bytes) and 491 do not.
    expect(trimmed.excerpt).toBe('𝒳'.repeat(490));
    expect(hoverPayloadBytes(trimmed)).toBe(2045);
    expect(
      hoverPayloadBytes({
        ...trimmed,
        excerpt: '𝒳'.repeat(491)
      })
    ).toBeGreaterThan(HOVER_PAYLOAD_MAX_UTF8_BYTES);
  });

  it('should trim a very large excerpt in linear time, not one serialisation per cut', () => {
    // The whole point of the cap is the oversize case: a 20 KB excerpt must
    // not cost one full canonicalisation per removed code point.
    const input: HoverPayloadInput = {
      title: 'Order history',
      excerpt: 'y'.repeat(20_000),
      properties: [{ label: 'Domain', value: 'Finance' }],
      provenance: 'Registry X'
    };
    const started = performance.now();
    const trimmed = trimHoverPayload(input);
    const elapsed = performance.now() - started;
    expect(hoverPayloadBytes(trimmed)).toBeLessThanOrEqual(HOVER_PAYLOAD_MAX_UTF8_BYTES);
    expect(trimmed.truncated).toBe(true);
    expect(trimmed.excerpt?.length).toBeGreaterThan(1000);
    expect(trimmed.title).toBe('Order history');
    // Linear: one byte budget and one pass. The quadratic walk this replaces
    // needed ~20 000 full serialisations of a 20 KB payload (seconds); the
    // budget is two orders of magnitude above the measured cost, so it only
    // fails if the complexity comes back.
    expect(elapsed).toBeLessThan(500);
  });
});

describe('validateHoverPayload (DS-1)', () => {
  const valid: HoverPayload = {
    described: true,
    title: 'Order history',
    excerpt: 'Deprecated variant.',
    properties: [{ label: 'Domain', value: 'Finance' }],
    provenance: 'Registry X · §4.2',
    truncated: false
  };

  it('should accept a payload the trimmer produced', () => {
    expect(validateHoverPayload(valid)).toBe(true);
    expect(validateHoverPayload(trimHoverPayload({ title: 'A', properties: [] }))).toBe(true);
  });

  it('should reject a non-payload shape', () => {
    expect(validateHoverPayload({ described: false })).toBe(false);
    expect(validateHoverPayload(null)).toBe(false);
    expect(validateHoverPayload([])).toBe(false);
    expect(validateHoverPayload({ ...valid, title: '' })).toBe(false);
    expect(validateHoverPayload({ ...valid, truncated: 'no' })).toBe(false);
    expect(validateHoverPayload({ ...valid, properties: [{ label: 'a' }] })).toBe(false);
    expect(validateHoverPayload({ ...valid, excerpt: 4 })).toBe(false);
  });

  it('should reject an over-cap payload', () => {
    expect(validateHoverPayload({ ...valid, excerpt: 'y'.repeat(4000) })).toBe(false);
  });

  it('should reject an identifier in any display field (DS-1)', () => {
    for (const id of [
      'entity:abc123',
      'occurrence:view-1/occ-2',
      '01ARZ3NDEKTSV4RRFFQ69G5FAV',
      '3f2504e0-4f89-11d3-9a0c-0305e82c3301'
    ]) {
      expect(looksLikeExplorerId(id), id).toBe(true);
      expect(validateHoverPayload({ ...valid, title: id }), id).toBe(false);
      expect(validateHoverPayload({ ...valid, excerpt: id }), id).toBe(false);
      expect(validateHoverPayload({ ...valid, provenance: id }), id).toBe(false);
      expect(validateHoverPayload({ ...valid, properties: [{ label: id, value: 'Finance' }] }), id).toBe(false);
      expect(
        validateHoverPayload({ ...valid, properties: [{ label: 'Key', value: id }] }),
        id
      ).toBe(false);
    }
    // A display label that merely contains digits and dashes is not an id.
    for (const label of ['Order 42', '§4.2', 'Registry X · entry 3', 'Q1-2026 rollup']) {
      expect(looksLikeExplorerId(label), label).toBe(false);
    }
  });
});

describe('hoverForFromDocument (DS-1 stub)', () => {
  it('should answer described:false for an occurrence the document does not describe', () => {
    const hoverFor = hoverForFromDocument({ hover: {} });
    expect(hoverFor('lineage', 'occ-1')).toEqual({ described: false });
  });

  it('should trim a raw input entry once and cache the result per looking view', () => {
    const hoverFor = hoverForFromDocument({
      hover: {
        'occ-1': { title: 'Order history', excerpt: 'y'.repeat(4000), properties: [], provenance: 'Registry X' }
      }
    });
    const first = hoverFor('lineage', 'occ-1');
    expect(first.described).toBe(true);
    if (!first.described) throw new Error('unreachable');
    expect(first.truncated).toBe(true);
    expect(hoverPayloadBytes(first)).toBeLessThanOrEqual(HOVER_PAYLOAD_MAX_UTF8_BYTES);
    // The same question is answered by the very same object…
    expect(hoverFor('lineage', 'occ-1')).toBe(first);
    // …while another view is a distinct cache entry: a view-scoped key may
    // describe the same occurrence differently, so the keys stay apart.
    const fromErd = hoverFor('erd', 'occ-1');
    expect(fromErd).toEqual(first);
    expect(fromErd).not.toBe(first);
  });

  it('should let a view-scoped key win over the shared occurrence key', () => {
    const hoverFor = hoverForFromDocument({
      hover: {
        'occ-1': { title: 'Shared title', properties: [] },
        'erd:occ-1': { title: 'ERD title', properties: [] }
      }
    });
    const erd = hoverFor('erd', 'occ-1');
    const lineage = hoverFor('lineage', 'occ-1');
    expect(erd.described && erd.title).toBe('ERD title');
    expect(lineage.described && lineage.title).toBe('Shared title');
  });

  it('should pass an already-trimmed payload through untouched', () => {
    const payload: HoverPayload = {
      described: true,
      title: 'Order history',
      properties: [],
      truncated: false
    };
    const hoverFor = hoverForFromDocument({ hover: { 'occ-1': payload } });
    expect(hoverFor('lineage', 'occ-1')).toBe(payload);
  });

  it('should gate a pre-shaped payload through the validator instead of trusting it', () => {
    // DS-1: the module's validator is the only gate between a generator and a
    // rendered hover surface, so a pre-shaped payload is validated like any
    // other. This one is id-shaped AND over the cap.
    const forged = {
      described: true,
      title: 'entity:abc123',
      excerpt: 'y'.repeat(4000),
      properties: [],
      truncated: false
    } as unknown as HoverPayload;
    const rejected: string[] = [];
    const hoverFor = hoverForFromDocument({
      hover: { 'occ-1': forged },
      onInvalid: (key) => rejected.push(key)
    });
    const result = hoverFor('lineage', 'occ-1');
    // Nothing to describe beats an id-shaped title on a rendered surface.
    expect(result).toEqual({ described: false });
    expect(result).not.toBe(forged);
    // A generator bug is surfaced, never swallowed.
    expect(rejected).toEqual(['lineage:occ-1']);
    // The host may ask again: the rejection is cached, the hook fires once.
    expect(hoverFor('lineage', 'occ-1')).toEqual({ described: false });
    expect(rejected).toEqual(['lineage:occ-1']);
  });

  it('should repair an over-cap pre-shaped payload by trimming it, never paint it raw', () => {
    const overCap: HoverPayload = {
      described: true,
      title: 'Order history',
      excerpt: 'y'.repeat(4000),
      properties: [{ label: 'Domain', value: 'Finance' }],
      truncated: false
    };
    const hoverFor = hoverForFromDocument({ hover: { 'occ-1': overCap } });
    const result = hoverFor('lineage', 'occ-1');
    expect(result).not.toBe(overCap);
    if (!result.described) throw new Error('unreachable');
    expect(validateHoverPayload(result)).toBe(true);
    expect(hoverPayloadBytes(result)).toBeLessThanOrEqual(HOVER_PAYLOAD_MAX_UTF8_BYTES);
    expect(result.truncated).toBe(true);
    // Trimming the same content twice is the same payload: the repair is the
    // trimmer's, not an ad-hoc shrink.
    expect(result).toEqual(trimHoverPayload(overCap));
  });

  it('should refuse a raw input whose title is an id, and report it', () => {
    const rejected: string[] = [];
    const hoverFor = hoverForFromDocument({
      hover: { 'occ-1': { title: 'occurrence:view-1/occ-2', properties: [] } },
      onInvalid: (key) => rejected.push(key)
    });
    expect(hoverFor('erd', 'occ-1')).toEqual({ described: false });
    expect(rejected).toEqual(['erd:occ-1']);
  });
});
