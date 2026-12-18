#!/usr/bin/env node
/**
 * Reproducible Brooklyn Nine-Nine (Seasons 1-8, 153 Episodes) Dataset Builder
 *
 * Compiles:
 *  - src/data/episodes.json      (153 episode metadata records)
 *  - src/data/characters.json    (canonical speaker catalog + aliases & line counts)
 *  - public/data/season-1..8.json (lazy-loaded per-season transcript bundles)
 *  - public/data/puzzles.json    (packed integer daily puzzle schedule)
 *
 * Packed integer encoding:
 *   packed = season * 1_000_000 + episode * 10_000 + lineIndex
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CACHE_DIR = path.join(__dirname, '.cache');
const SRC_DATA_DIR = path.join(ROOT_DIR, 'src', 'data');
const PUBLIC_DATA_DIR = path.join(ROOT_DIR, 'public', 'data');

const PREMIERE_PRNG_SEED = 20130917; // Brooklyn Nine-Nine premiere: Sept 17, 2013
const SEASON_MULTIPLIER = 1_000_000;
const EPISODE_MULTIPLIER = 10_000;

const EXPECTED_SEASON_COUNTS = {
  1: 22,
  2: 23,
  3: 23,
  4: 22,
  5: 22,
  6: 18,
  7: 13,
  8: 10,
};

const WIKI_UA =
  'TitleOfYourGuessTapeDatasetBuilder/1.0 (https://github.com/sthefanoc/title-of-your-guess-tape)';
const OS_UA = 'TemporaryUserAgent';

// ---------------------------------------------------------------------------
// Canonical Character Catalog & Alias Normalization Rules
// ---------------------------------------------------------------------------

const CHARACTER_DEFINITIONS = [
  {
    canonical: 'Jake',
    fullName: 'Detective Jake Peralta',
    aliases: [
      'Jake Peralta',
      'Detective Jake Peralta',
      'Peralta',
      'Jacob Peralta',
      'Det. Peralta',
      'Detective Peralta',
      'Mangy Carl',
      'Larry Sherbert',
    ],
  },
  {
    canonical: 'Holt',
    fullName: 'Captain Raymond Holt',
    aliases: [
      'Captain Raymond Holt',
      'Raymond Holt',
      'Ray Holt',
      'Captain Holt',
      'Capt. Holt',
      'Commissioner Holt',
      'Officer Holt',
      'Velvet Thunder',
      'Greg Stickney',
    ],
  },
  {
    canonical: 'Amy',
    fullName: 'Sergeant Amy Santiago',
    aliases: [
      'Amy Santiago',
      'Detective Amy Santiago',
      'Sergeant Amy Santiago',
      'Sgt. Amy Santiago',
      'Santiago',
      'Detective Santiago',
      'Sergeant Santiago',
    ],
  },
  {
    canonical: 'Terry',
    fullName: 'Lieutenant Terry Jeffords',
    aliases: [
      'Sergeant Terry Jeffords',
      'Lieutenant Terry Jeffords',
      'Captain Terry Jeffords',
      'Terry Jeffords',
      'Jeffords',
      'Sergeant Jeffords',
      'Sgt. Jeffords',
      'Lt. Jeffords',
      'The Ebony Falcon',
    ],
  },
  {
    canonical: 'Rosa',
    fullName: 'Detective Rosa Diaz',
    aliases: [
      'Rosa Diaz',
      'Detective Rosa Diaz',
      'Diaz',
      'Detective Diaz',
      'Det. Diaz',
      'Emily Goldfinch',
    ],
  },
  {
    canonical: 'Charles',
    fullName: 'Detective Charles Boyle',
    aliases: [
      'Charles Boyle',
      'Detective Charles Boyle',
      'Boyle',
      'Detective Boyle',
      'Det. Boyle',
    ],
  },
  {
    canonical: 'Gina',
    fullName: 'Gina Linetti',
    aliases: ['Gina Linetti', 'Linetti', 'Regina Linetti'],
  },
  {
    canonical: 'Hitchcock',
    fullName: 'Detective Michael Hitchcock',
    aliases: ['Michael Hitchcock', 'Detective Michael Hitchcock', 'Detective Hitchcock'],
  },
  {
    canonical: 'Scully',
    fullName: 'Detective Norm Scully',
    aliases: ['Norm Scully', 'Detective Norm Scully', 'Detective Scully'],
  },
  {
    canonical: 'Kevin',
    fullName: 'Dr. Kevin Cozner',
    aliases: ['Kevin Cozner', 'Dr. Kevin Cozner', 'Professor Kevin Cozner', 'Cozner'],
  },
  {
    canonical: 'Doug Judy',
    fullName: 'Doug Judy (The Pontiac Bandit)',
    aliases: ['The Pontiac Bandit', 'Pontiac Bandit', 'Judy'],
  },
  {
    canonical: 'Pimento',
    fullName: 'Adrian Pimento',
    aliases: ['Adrian Pimento', 'Detective Adrian Pimento', 'Adrian', 'Paul Sneed'],
  },
  {
    canonical: 'Wuntch',
    fullName: 'Deputy Chief Madeline Wuntch',
    aliases: [
      'Madeline Wuntch',
      'Deputy Chief Madeline Wuntch',
      'Captain Madeline Wuntch',
      'Chief Wuntch',
      'Captain Wuntch',
      'Madeline',
    ],
  },
  {
    canonical: 'The Vulture',
    fullName: 'Captain Keith Pembroke (The Vulture)',
    aliases: ['Vulture', 'Keith Pembroke', 'Detective Pembroke', 'Captain Pembroke', 'Pembroke'],
  },
  {
    canonical: 'Bill',
    fullName: 'Bill Hummertrout',
    aliases: ['Bill Hummertrout', 'Fake Charles'],
  },
  {
    canonical: 'Cheddar',
    fullName: 'Cheddar the Dog',
    aliases: ['Cheddar the Dog'],
  },
  {
    canonical: 'CJ',
    fullName: 'Captain Jason "C.J." Stentley',
    aliases: ['C.J.', 'Captain Stentley', 'Jason Stentley', 'Captain Jason Stentley', 'Stentley'],
  },
  {
    canonical: 'Teddy',
    fullName: 'Detective Teddy Wells',
    aliases: ['Teddy Wells', 'Teddy Ramos', 'Detective Teddy Wells'],
  },
  {
    canonical: 'Caleb',
    fullName: 'Caleb John Gosche',
    aliases: ['Caleb the Cannibal', 'Caleb John Gosche'],
  },
  {
    canonical: 'Mlepnos',
    fullName: 'Mlep(clay)nos',
    aliases: ['Mlep(clay)nos', 'Mlepclaynos', 'Jerry Barfralatistan'],
  },
  {
    canonical: 'Sophia',
    fullName: 'Sophia Perez',
    aliases: ['Sophia Perez'],
  },
  {
    canonical: 'Marcus',
    fullName: 'Marcus',
    aliases: ['Nephew Marcus'],
  },
  {
    canonical: 'Genevieve',
    fullName: 'Genevieve Mirren-Carter',
    aliases: ['Genevieve Mirren-Carter'],
  },
  {
    canonical: 'Nikolaj',
    fullName: 'Nikolaj Boyle',
    aliases: ['Nikolaj Boyle'],
  },
  {
    canonical: 'Sharon',
    fullName: 'Sharon Jeffords',
    aliases: ['Sharon Jeffords'],
  },
  {
    canonical: 'Roger Peralta',
    fullName: 'Captain Roger Peralta',
    aliases: ['Roger', 'Captain Roger Peralta'],
  },
  {
    canonical: 'Karen Peralta',
    fullName: 'Karen Peralta',
    aliases: ['Karen'],
  },
  {
    canonical: 'Victor Santiago',
    fullName: 'Victor Santiago',
    aliases: ['Mr. Santiago', 'Victor'],
  },
  {
    canonical: 'Camila Santiago',
    fullName: 'Camila Santiago',
    aliases: ['Mrs. Santiago', 'Camila'],
  },
  {
    canonical: 'Dozerman',
    fullName: 'Captain Seth Dozerman',
    aliases: ['Seth Dozerman', 'Captain Dozerman', 'Captain Seth Dozerman'],
  },
  {
    canonical: 'Podolski',
    fullName: 'Deputy Commissioner Podolski',
    aliases: ['Commissioner Podolski', 'Deputy Commissioner Podolski'],
  },
  {
    canonical: 'Lohank',
    fullName: 'Detective Lohank',
    aliases: ['Detective Lohank'],
  },
  {
    canonical: 'Captain Kim',
    fullName: 'Captain Julie Kim',
    aliases: ['Julie Kim', 'Captain Julie Kim'],
  },
  {
    canonical: 'Debbie',
    fullName: 'Officer Debbie Fogle',
    aliases: ['Debbie Fogle', 'Officer Debbie Fogle'],
  },
  {
    canonical: 'Dillman',
    fullName: 'Detective Frank Dillman',
    aliases: ['Frank Dillman', 'Detective Frank Dillman'],
  },
  {
    canonical: "O'Sullivan",
    fullName: "Frank O'Sullivan",
    aliases: ["Frank O'Sullivan", "Patrolman O'Sullivan"],
  },
  {
    canonical: 'John Kelly',
    fullName: 'Commissioner John Kelly',
    aliases: ['Commissioner Kelly', 'Commissioner John Kelly'],
  },
  {
    canonical: 'Trudy Judy',
    fullName: 'Trudy Judy',
    aliases: ['Trudy'],
  },
  {
    canonical: 'Figgis',
    fullName: 'Jimmy "The Butcher" Figgis',
    aliases: ['Jimmy Figgis', 'Jimmy "The Butcher" Figgis'],
  },
  {
    canonical: 'Bob Annderson',
    fullName: 'Agent Bob Annderson',
    aliases: ['Bob', 'Special Agent Bob Annderson'],
  },
  {
    canonical: 'Seamus Murphy',
    fullName: 'Seamus Murphy',
    aliases: ['Seamus'],
  },
  {
    canonical: 'Melanie Hawkins',
    fullName: 'Lieutenant Melanie Hawkins',
    aliases: ['Hawkins', 'Lt. Hawkins', 'Lieutenant Hawkins'],
  },
  {
    canonical: 'Jack Danger',
    fullName: 'Agent Jack Danger (USPIS)',
    aliases: ['Jackie Donger', 'Agent Danger'],
  },
  {
    canonical: 'Philip Davidson',
    fullName: 'Dr. Philip Davidson',
    aliases: ['Philip', 'Dr. Davidson', 'Davidson'],
  },
  {
    canonical: 'Stevie',
    fullName: 'Detective Stevie Schillens',
    aliases: ['Stevie Schillens'],
  },
  {
    canonical: 'Lynn Boyle',
    fullName: 'Lynn Boyle',
    aliases: ['Lynn'],
  },
  {
    canonical: 'Darlene Linetti',
    fullName: 'Darlene Linetti',
    aliases: ['Darlene'],
  },
  {
    canonical: 'Eleanor',
    fullName: 'Eleanor Horstweil',
    aliases: ['Eleanor Horstweil'],
  },
  {
    canonical: 'Gintars',
    fullName: 'Gintars Irbe',
    aliases: ['Gintars Irbe'],
  },
  {
    canonical: 'Vivian',
    fullName: 'Vivian Ludley',
    aliases: ['Vivian Ludley'],
  },
];

function normalizeLookupKey(raw) {
  return raw
    .toLowerCase()
    .replace(/['’`]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SPEAKER_ALIAS_MAP = new Map();
const CANONICAL_CHARACTER_MAP = new Map();

for (const def of CHARACTER_DEFINITIONS) {
  CANONICAL_CHARACTER_MAP.set(def.canonical, def);
  SPEAKER_ALIAS_MAP.set(normalizeLookupKey(def.canonical), def.canonical);
  SPEAKER_ALIAS_MAP.set(normalizeLookupKey(def.fullName), def.canonical);
  for (const alias of def.aliases) {
    SPEAKER_ALIAS_MAP.set(normalizeLookupKey(alias), def.canonical);
  }
}

// Common script typos & shorthand overrides observed in raw transcripts
const EXTRA_SPEAKER_OVERRIDES = {
  jake: 'Jake',
  'jake peralta': 'Jake',
  peralta: 'Jake',
  larry: 'Jake',
  holt: 'Holt',
  'raymond holt': 'Holt',
  'captain holt': 'Holt',
  'cpt holt': 'Holt',
  'capt holt': 'Holt',
  greg: 'Holt',
  amy: 'Amy',
  santiago: 'Amy',
  'amy santiago': 'Amy',
  terry: 'Terry',
  jeffords: 'Terry',
  'sgt jeffords': 'Terry',
  'terry jeffords': 'Terry',
  rosa: 'Rosa',
  diaz: 'Rosa',
  'rosa diaz': 'Rosa',
  charles: 'Charles',
  boyle: 'Charles',
  'charles boyle': 'Charles',
  gina: 'Gina',
  linetti: 'Gina',
  'gina linetti': 'Gina',
  hitchcock: 'Hitchcock',
  scully: 'Scully',
  kevin: 'Kevin',
  'doug judy': 'Doug Judy',
  pimento: 'Pimento',
  'adrian pimento': 'Pimento',
  wuntch: 'Wuntch',
  wuntsch: 'Wuntch',
  'madeline wuntch': 'Wuntch',
  vulture: 'The Vulture',
  'the vulture': 'The Vulture',
  pembroke: 'The Vulture',
  bill: 'Bill',
  cheddar: 'Cheddar',
  cj: 'CJ',
  'c j': 'CJ',
  stentley: 'CJ',
  teddy: 'Teddy',
  caleb: 'Caleb',
  mlepnos: 'Mlepnos',
  sophia: 'Sophia',
  marcus: 'Marcus',
  genevieve: 'Genevieve',
  nikolaj: 'Nikolaj',
  sharon: 'Sharon',
  dozerman: 'Dozerman',
  podolski: 'Podolski',
  lohank: 'Lohank',
  'captain kim': 'Captain Kim',
  debbie: 'Debbie',
  'debbie fogle': 'Debbie',
  dillman: 'Dillman',
  "o'sullivan": "O'Sullivan",
  osullivan: "O'Sullivan",
  'john kelly': 'John Kelly',
  'trudy judy': 'Trudy Judy',
  figgis: 'Figgis',
  'jimmy figgis': 'Figgis',
  'seamus murphy': 'Seamus Murphy',
  hawkins: 'Melanie Hawkins',
  'melanie hawkins': 'Melanie Hawkins',
  'jack danger': 'Jack Danger',
  'philip davidson': 'Philip Davidson',
};

for (const [k, v] of Object.entries(EXTRA_SPEAKER_OVERRIDES)) {
  SPEAKER_ALIAS_MAP.set(k, v);
}

const NON_INDIVIDUAL_SPEAKERS = new Set([
  'all',
  'both',
  'everyone',
  'together',
  'squad',
  'crowd',
  'men',
  'women',
  'man',
  'woman',
  'guy',
  'girl',
  'boy',
  'kid',
  'cop',
  'officer',
  'police',
  'guard',
  'prisoner',
  'suspect',
  'perp',
  'waiter',
  'waitress',
  'bartender',
  'doctor',
  'nurse',
  'judge',
  'lawyer',
  'narrator',
  'announcer',
  'voice',
  'radio',
  'tv',
  'phone',
  'action',
  'scene',
  'cut',
  'location',
  'previously',
  'note',
  'title',
]);

/**
 * Normalizes a raw speaker tag from any transcript source into a canonical speaker name,
 * or returns null for group cues ("Both", "All") and unnamed extras ("Man #1").
 */
function normalizeSpeakerName(rawSpeaker) {
  if (!rawSpeaker || typeof rawSpeaker !== 'string') {
    return null;
  }

  let cleaned = rawSpeaker
    .replace(/'''|''/g, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/'s\s+voice$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned.length > 36) {
    return null;
  }

  // Reject multi-speaker tags like "Jake & Amy", "Hitchcock and Scully"
  if (/\s(?:&|and|\/)\s/i.test(cleaned)) {
    return null;
  }

  const key = normalizeLookupKey(cleaned);
  if (!key || NON_INDIVIDUAL_SPEAKERS.has(key) || /\d/.test(key)) {
    return null;
  }

  const direct = SPEAKER_ALIAS_MAP.get(key);
  if (direct) {
    return direct;
  }

  // Strip rank prefixes ("Detective ", "Sergeant ", "Captain ", "Officer ", "Dr. ")
  const strippedRank = key.replace(
    /^(?:detective|det|sergeant|sgt|lieutenant|lt|captain|capt|cpt|commissioner|deputy chief|chief|officer|agent|dr|professor|mr|mrs|ms)\s+/,
    '',
  );
  if (SPEAKER_ALIAS_MAP.has(strippedRank)) {
    return SPEAKER_ALIAS_MAP.get(strippedRank);
  }

  return null;
}

// ---------------------------------------------------------------------------
// Pure-Node Archive Readers (.tar.gz & .xlsx) & CSV Parser
// ---------------------------------------------------------------------------

/**
 * RFC 4180 CSV parser handling quoted commas and escaped double-quotes.
 */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cols) => {
    const record = {};
    for (let c = 0; c < headers.length; c += 1) {
      record[headers[c]] = (cols[c] ?? '').trim();
    }
    return record;
  });
}

/**
 * Pure-Node POSIX USTAR .tar.gz reader (zero external dependencies).
 */
function readTarGzEntries(gzBuffer) {
  const tar = zlib.gunzipSync(gzBuffer);
  const entries = new Map();
  let offset = 0;

  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) {
      break;
    }

    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const fullName = prefix ? `${prefix}/${rawName}` : rawName;
    const sizeOctal = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
    const size = sizeOctal ? Number.parseInt(sizeOctal, 8) : 0;
    const typeFlag = header[156];

    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    if ((typeFlag === 0 || typeFlag === 48) && size > 0 && dataEnd <= tar.length) {
      entries.set(fullName, tar.subarray(dataStart, dataEnd));
    }

    offset = dataStart + Math.ceil(size / 512) * 512;
  }

  return entries;
}

/**
 * Pure-Node ZIP / .xlsx reader using Central Directory entries + zlib.inflateRawSync.
 */
function unzipEntries(zipBuffer) {
  const entries = new Map();
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= Math.max(0, zipBuffer.length - 65558); i -= 1) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP buffer: EOCD signature not found');
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  let cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (zipBuffer.readUInt32LE(cdOffset) !== 0x02014b50) {
      break;
    }
    const method = zipBuffer.readUInt16LE(cdOffset + 10);
    const compressedSize = zipBuffer.readUInt32LE(cdOffset + 20);
    const fileNameLen = zipBuffer.readUInt16LE(cdOffset + 28);
    const extraLen = zipBuffer.readUInt16LE(cdOffset + 30);
    const commentLen = zipBuffer.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cdOffset + 42);
    const fileName = zipBuffer
      .subarray(cdOffset + 46, cdOffset + 46 + fileNameLen)
      .toString('utf8');

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = zipBuffer.subarray(dataStart, dataStart + compressedSize);

    if (method === 0) {
      entries.set(fileName, rawSlice);
    } else if (method === 8) {
      entries.set(fileName, zlib.inflateRawSync(rawSlice));
    }

    cdOffset += 46 + fileNameLen + extraLen + commentLen;
  }

  return entries;
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)));
}

/**
 * Extracts `[col0, col1, ...]` rows from `xl/worksheets/sheet1.xml` + `xl/sharedStrings.xml`.
 */
function readXlsxRows(xlsxBuffer) {
  const files = unzipEntries(xlsxBuffer);
  const sharedStrings = [];
  const ssXml = files.get('xl/sharedStrings.xml')?.toString('utf8') ?? '';
  for (const siMatch of ssXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
    const parts = [];
    for (const tMatch of siMatch[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) {
      parts.push(decodeXmlEntities(tMatch[1]));
    }
    sharedStrings.push(parts.join(''));
  }

  const sheetXml = files.get('xl/worksheets/sheet1.xml')?.toString('utf8') ?? '';
  const rows = [];
  for (const rowMatch of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = [];
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cellMatch[1];
      const inner = cellMatch[2];
      const isShared = /\bt="s"/.test(attrs);
      const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/);
      if (isShared && vMatch) {
        cells.push(sharedStrings[Number(vMatch[1])] ?? '');
      } else if (vMatch) {
        cells.push(decodeXmlEntities(vMatch[1]));
      } else {
        const inlineParts = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) =>
          decodeXmlEntities(m[1]),
        );
        cells.push(inlineParts.join(''));
      }
    }
    if (cells.length > 0) {
      rows.push(cells);
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Upstream Cache Loader (Auto-fetches on fresh clone, instant when cached)
// ---------------------------------------------------------------------------

async function ensureCachedFile(relativePath, fetcher) {
  const fullPath = path.join(CACHE_DIR, relativePath);
  try {
    return await fs.readFile(fullPath);
  } catch {
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    const data = await fetcher();
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    await fs.writeFile(fullPath, buf);
    return buf;
  }
}

async function fetchUrlBuffer(url, headers = { 'User-Agent': WIKI_UA }) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

// ---------------------------------------------------------------------------
// Dialogue Text Normalization & Transcript Parsers
// ---------------------------------------------------------------------------

const WATERMARK_PATTERNS = [
  /\bripped by\s+\S+/gi,
  /\bsynced and corrected by[\s\S]*$/i,
  /\bsubtitles by[\s\S]*$/i,
  /\bwww\.\S+\.(?:com|org|net)\b/gi,
  /\bopensubtitles\.org\b/gi,
  /\baddic7ed\.com\b/gi,
];

function cleanDialogueText(rawText) {
  if (!rawText) return '';
  let text = decodeXmlEntities(rawText)
    .replace(/'''|''/g, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\*[^*]+\*/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, '...')
    .replace(/—/g, ' - ');

  for (const pat of WATERMARK_PATTERNS) {
    text = text.replace(pat, ' ');
  }

  // Strip leading subtitle turn indicators (">", "- ")
  text = text.replace(/^[>\-–—]+\s*/, '').replace(/\s+-\s+(?=[A-Z])/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();

  // Drop pure musical lyric cues
  if (text.includes('♪') || text.includes('♫')) {
    return '';
  }

  // Capitalize leading sentence letter if an upstream transcript line was typed all-lowercase
  if (/^[a-z]/.test(text)) {
    text = text[0].toUpperCase() + text.slice(1);
  }
  text = text.replace(/([.?!]\s+)([a-z])/g, (_, punct, ch) => `${punct}${ch.toUpperCase()}`);

  return text;
}

function isSceneBoundaryLine(rawLine) {
  const trimmed = rawLine.trim();
  if (!trimmed) return false;
  if (/^(?:---+|<hr\b|\*\*\*+)/i.test(trimmed)) return true;
  if (/^\[(?:scene|location|cut to|int\.|ext\.|at the|back at|later|flashback)/i.test(trimmed)) {
    return true;
  }
  if (/^\((?:scene|cut to|at the|back at|later|flashback)/i.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Extracts `{ speaker, text, scene }` lines from any `{{Dialogue ...}}` blocks inside a page.
 */
function parseDialogueTemplateBlocks(wikitext, startScene = 0) {
  const lines = [];
  let scene = startScene;

  for (const match of wikitext.matchAll(/\{\{Dialogue([\s\S]*?)\}\}/gi)) {
    const body = match[1];
    const codeMap = new Map();
    for (const rawLine of body.split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      const assignMatch = trimmed.match(/^\|([A-Za-z0-9_]+)\s*=\s*(.+)$/);
      if (assignMatch) {
        codeMap.set(assignMatch[1].toLowerCase(), normalizeSpeakerName(assignMatch[2]));
        continue;
      }
      const turnMatch = trimmed.match(/^\|([A-Za-z0-9_]+)\|\s*:?\s*(.+)$/);
      if (turnMatch) {
        const key = turnMatch[1].toLowerCase();
        if (key === 'action' || key === 'scene') {
          continue;
        }
        if (codeMap.has(key)) {
          const speaker = codeMap.get(key);
          const text = cleanDialogueText(turnMatch[2]);
          if (text.length >= 2) {
            lines.push({
              index: lines.length,
              speaker,
              text,
              scene,
            });
          }
        }
      }
    }
    scene += 1;
  }

  return lines;
}

/**
 * Parses full speaker-attributed scripts from Brooklyn Nine-Nine Wiki (/Transcript)
 * and Forever Dreaming (Hugging Face sedthh/fd_dialogue).
 */
function parseAttributedScript(rawScript, { allowMultilineContinuation = false } = {}) {
  // If the transcript page is structured primarily with MediaWiki {{Dialogue}} templates, parse those directly!
  if (/\{\{Dialogue/i.test(rawScript)) {
    const templateLines = parseDialogueTemplateBlocks(rawScript);
    if (templateLines.length >= 20) {
      return templateLines;
    }
  }

  const lines = [];
  let scene = 0;
  let pendingSpeaker = null;
  let pendingParts = [];

  const flushPending = () => {
    if (pendingParts.length === 0) return;
    const text = cleanDialogueText(pendingParts.join(' '));
    if (text.length >= 2) {
      lines.push({
        index: lines.length,
        speaker: pendingSpeaker,
        text,
        scene,
      });
    }
    pendingSpeaker = null;
    pendingParts = [];
  };

  // Pre-normalize <br> tags into newlines and NBSP (\u00A0) into spaces
  const preNormalized = rawScript
    .replace(/\u00a0/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n');

  for (const rawLine of preNormalized.split(/\r?\n/)) {
    let trimmed = rawLine
      .replace(/<\/?p\b[^>]*>/gi, '')
      .replace(/<\/?nowiki\b[^>]*>/gi, '')
      .replace(/<\/?u>/gi, '')
      .trim();

    if (!trimmed) {
      continue;
    }
    if (
      trimmed.startsWith('[[Category:') ||
      trimmed.startsWith('__NOTOC__') ||
      trimmed.startsWith('{{') ||
      trimmed.startsWith('}}') ||
      trimmed.startsWith('< [[') ||
      trimmed.startsWith('==') ||
      trimmed === '<poem>' ||
      trimmed === '</poem>'
    ) {
      if (trimmed.startsWith('==')) {
        flushPending();
        scene += 1;
      }
      continue;
    }

    // Standalone italicized stage direction lines in Fandom wikitext (e.g. ''Larry revs the engine...'')
    if (/^''[^']+''$/.test(trimmed) && !trimmed.includes(':')) {
      continue;
    }

    // Unwrap wikilinks and bold/italic apostrophes BEFORE matching "Speaker: Dialogue"
    const unwrapped = trimmed
      .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
      .replace(/'''''|'''|''/g, '')
      .trim();

    if (!unwrapped) continue;

    if (isSceneBoundaryLine(unwrapped) || /^\[[A-Z0-9 '&.-]{3,40}\]$/.test(unwrapped)) {
      flushPending();
      scene += 1;
      continue;
    }
    if (/^\[[^\]]+\]$/.test(unwrapped) || /^\([^)]+\)$/.test(unwrapped)) {
      continue;
    }

    // Remove leading stage direction brackets before a speaker tag on the same line
    const withoutLeadingStage = unwrapped.replace(/^(?:\[[^\]]+\]\s*)+/, '').trim();

    // Match speaker prefixes:
    //   Jake: Hello...
    //   LARRY (Jake): "Greg."
    //   Jake; Hello... (Forever Dreaming typo in S08E10)
    const speakerMatch = withoutLeadingStage.match(
      /^:?([A-Z][A-Za-z0-9 .''()-]{1,34}?)\s*[:;]\s+(.+)$/,
    );

    if (speakerMatch) {
      const candidateRawSpeaker = speakerMatch[1].trim();
      const rest = speakerMatch[2].trim();

      // Check parenthetical alias first if present, e.g. "LARRY (Jake)" -> "Jake"
      const parenAlias = candidateRawSpeaker.match(/\(([^)]+)\)/)?.[1];
      const normalized =
        (parenAlias ? normalizeSpeakerName(parenAlias) : null) ??
        normalizeSpeakerName(candidateRawSpeaker);
      const rawKey = normalizeLookupKey(candidateRawSpeaker);
      const looksLikeSpeakerTag =
        normalized !== null ||
        NON_INDIVIDUAL_SPEAKERS.has(rawKey) ||
        candidateRawSpeaker.split(/\s+/).length <= 3;

      if (looksLikeSpeakerTag) {
        flushPending();
        pendingSpeaker = normalized;
        if (rest) {
          pendingParts.push(rest);
        }
        if (!allowMultilineContinuation) {
          flushPending();
        }
        continue;
      }
    }

    // Continuation line in Forever Dreaming multi-line wrap
    if (allowMultilineContinuation && pendingParts.length > 0) {
      pendingParts.push(withoutLeadingStage);
    }
  }
  flushPending();
  return lines;
}

/**
 * Parses an OpenSubtitles BluRay SDH .srt file, tracking scene breaks from timestamp gaps (>4.0s),
 * extracting explicit BluRay SDH speaker prefixes ("PERALTA: ..."), and coalescing mid-sentence wraps.
 */
function parseSrtTranscript(srtContent) {
  const blocks = srtContent.replace(/^\uFEFF/, '').split(/\r?\n\r?\n+/);
  const rawCues = [];

  const parseTimestampMs = (ts) => {
    const m = ts.match(/(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/);
    if (!m) return 0;
    return (
      Number(m[1]) * 3_600_000 +
      Number(m[2]) * 60_000 +
      Number(m[3]) * 1_000 +
      Number(m[4])
    );
  };

  for (const block of blocks) {
    const bLines = block.trim().split(/\r?\n/);
    if (bLines.length < 2) continue;
    const timeIdx = bLines.findIndex((l) => l.includes('-->'));
    if (timeIdx < 0) continue;
    const [startStr, endStr] = bLines[timeIdx].split('-->');
    const startMs = parseTimestampMs(startStr);
    const endMs = parseTimestampMs(endStr);
    const cueBody = bLines.slice(timeIdx + 1).join(' ').trim();
    if (!cueBody) continue;

    // Split dual-speaker cues ("- PERALTA: Hey! - HOLT: Detective.")
    const subTurns = cueBody.startsWith('-')
      ? cueBody.split(/\s*(?:^|\s)-\s+/).filter(Boolean)
      : [cueBody];

    for (const turn of subTurns) {
      let speaker = null;
      let textPart = turn;
      const sdhMatch = turn.match(/^([A-Z][A-Z0-9 .''-]{1,22}):\s*([\s\S]+)$/);
      if (sdhMatch) {
        speaker = normalizeSpeakerName(sdhMatch[1]);
        textPart = sdhMatch[2];
      }
      const cleaned = cleanDialogueText(textPart);
      if (!cleaned) continue;
      rawCues.push({ startMs, endMs, speaker, text: cleaned });
    }
  }

  // Coalesce mid-sentence subtitle wraps within the same scene & speaker
  const merged = [];
  let scene = 0;

  for (let i = 0; i < rawCues.length; i += 1) {
    const cue = rawCues[i];
    if (i > 0 && cue.startMs - rawCues[i - 1].endMs > 4_000) {
      scene += 1;
    }

    const prev = merged.at(-1);
    const canCoalesce =
      prev &&
      prev.scene === scene &&
      !/[.?!…"']$/.test(prev.text) &&
      cue.speaker === null &&
      prev.text.length + 1 + cue.text.length <= 200;

    if (canCoalesce) {
      prev.text = `${prev.text} ${cue.text}`.replace(/\s+/g, ' ').trim();
    } else {
      merged.push({
        index: merged.length,
        speaker: cue.speaker,
        text: cue.text,
        scene,
      });
    }
  }

  return merged;
}

/**
 * Parses an atharva-naik episode JSON array, coalescing mid-sentence subtitle wraps
 * while respecting ">" speaker-turn markers.
 */
function parseAtharvaLines(rawArray) {
  const merged = [];
  let scene = 0;
  let linesSinceTurn = 0;

  for (const rawItem of rawArray) {
    const str = String(rawItem ?? '').trim();
    if (!str) continue;
    const isNewTurn = str.startsWith('>') || str.startsWith('-');

    // Check inline speaker tag if any
    let speaker = null;
    let body = str.replace(/^[>\-–]+\s*/, '');
    const colonMatch = body.match(/^([A-Z][A-Z0-9 .''-]{1,22}):\s+(.+)$/);
    if (colonMatch) {
      speaker = normalizeSpeakerName(colonMatch[1]);
      if (speaker || NON_INDIVIDUAL_SPEAKERS.has(normalizeLookupKey(colonMatch[1]))) {
        body = colonMatch[2];
      }
    }

    const cleaned = cleanDialogueText(body);
    if (!cleaned) continue;

    const prev = merged.at(-1);
    const canCoalesce =
      prev &&
      !isNewTurn &&
      speaker === null &&
      linesSinceTurn < 4 &&
      !/[.?!…"']$/.test(prev.text) &&
      prev.text.length + 1 + cleaned.length <= 200;

    if (canCoalesce) {
      prev.text = `${prev.text} ${cleaned}`.replace(/\s+/g, ' ').trim();
      linesSinceTurn += 1;
    } else {
      merged.push({
        index: merged.length,
        speaker,
        text: cleaned,
        scene,
      });
      linesSinceTurn = 1;
    }
  }

  return merged;
}

// ---------------------------------------------------------------------------
// Secondary Speaker-Attribution Sources (Wikiquote + Fandom {{Dialogue}} + S1-S4 XLSX)
// ---------------------------------------------------------------------------

/**
 * Parses Wikiquote `Brooklyn Nine-Nine (season 1..8)` pages into a Map<"season:episode", Array<{speaker, text}>>.
 */
function parseWikiquoteByEpisode(wikiquoteJson, episodesMeta) {
  const byEp = new Map();
  const titleToCoord = new Map();
  for (const ep of episodesMeta) {
    titleToCoord.set(`${ep.season}:${normalizeLookupKey(ep.title)}`, `${ep.season}:${ep.episode}`);
  }

  for (const page of Object.values(wikiquoteJson?.query?.pages ?? {})) {
    const pageTitle = page?.title ?? '';
    const seasonMatch = pageTitle.match(/season\s+(\d+)/i);
    if (!seasonMatch) continue;
    const season = Number(seasonMatch[1]);
    const text = page?.revisions?.[0]?.slots?.main?.['*'] ?? '';

    let currentKey = null;
    for (const line of text.split(/\r?\n/)) {
      const headingMatch = line.match(/^===+\s*(.+?)\s*===+$/);
      if (headingMatch) {
        const rawH = headingMatch[1].replace(/'''|''/g, '');
        const bracketCode = rawH.match(/\[(\d+)\.(\d+)\]/);
        if (bracketCode) {
          currentKey = `${Number(bracketCode[1])}:${Number(bracketCode[2])}`;
        } else {
          const cleanH = normalizeLookupKey(rawH.replace(/\[\[[^|\]]*\|([^\]]+)\]\]/g, '$1'));
          currentKey = titleToCoord.get(`${season}:${cleanH}`) ?? null;
        }
        continue;
      }

      if (!currentKey) continue;
      const quoteMatch = line.match(/^:+'''([^']+)'''\s*:\s*(.+)$/);
      if (quoteMatch) {
        const speaker = normalizeSpeakerName(quoteMatch[1].replace(/:$/, ''));
        const dialogue = cleanDialogueText(quoteMatch[2]);
        if (speaker && dialogue.length >= 12) {
          const bucket = byEp.get(currentKey) ?? [];
          bucket.push({ speaker, text: dialogue });
          byEp.set(currentKey, bucket);
        }
      }
    }
  }
  return byEp;
}

/**
 * Parses Fandom Episode Page `{{Dialogue |J=Jake Peralta |J| ...}}` and bold quote lines.
 */
function parseFandomEpisodeQuotes(fandomEpisodesPages, episodesMeta) {
  const byEp = new Map();
  const titleLookup = new Map();

  for (const ep of episodesMeta) {
    const key = `${ep.season}:${ep.episode}`;
    const baseNorm = normalizeLookupKey(ep.title);
    titleLookup.set(baseNorm, key);
    titleLookup.set(baseNorm.replace(/\bpart\b/g, 'pt'), key);
    titleLookup.set(baseNorm.replace(/\bpt\b/g, 'part'), key);
    if (!baseNorm.startsWith('the ')) {
      titleLookup.set(`the ${baseNorm}`, key);
    }
  }

  for (const page of Object.values(fandomEpisodesPages)) {
    if (!page || page.missing !== undefined) continue;
    const rawTitle = (page.title ?? '').replace(/\s*\(episode\)\s*$/i, '');
    const epKey = titleLookup.get(normalizeLookupKey(rawTitle));
    if (!epKey) continue;

    const wikitext = page?.revisions?.[0]?.slots?.main?.['*'] ?? '';
    const bucket = byEp.get(epKey) ?? [];

    // 1. {{Dialogue ...}} templates
    for (const match of wikitext.matchAll(/\{\{Dialogue([\s\S]*?)\}\}/gi)) {
      const body = match[1];
      const codeMap = new Map();
      for (const line of body.split(/\r?\n/)) {
        const trimmed = line.trim();
        const assignMatch = trimmed.match(/^\|([A-Za-z0-9_]+)\s*=\s*(.+)$/);
        if (assignMatch) {
          codeMap.set(assignMatch[1], normalizeSpeakerName(assignMatch[2]));
          continue;
        }
        const turnMatch = trimmed.match(/^\|([A-Za-z0-9_]+)\|\s*:?\s*(.+)$/);
        if (turnMatch && codeMap.has(turnMatch[1])) {
          const speaker = codeMap.get(turnMatch[1]);
          const dialogue = cleanDialogueText(turnMatch[2]);
          if (speaker && dialogue.length >= 12) {
            bucket.push({ speaker, text: dialogue });
          }
        }
      }
    }

    // 2. Bold '''Speaker''': lines in Cold Open / Quotes
    for (const line of wikitext.split(/\r?\n/)) {
      const boldMatch = line.match(/^[*:]?\s*'''([^']{2,32}?)'''\s*:?\s+(.+)$/);
      if (boldMatch) {
        const speaker = normalizeSpeakerName(boldMatch[1].replace(/:$/, ''));
        const dialogue = cleanDialogueText(boldMatch[2]);
        if (speaker && dialogue.length >= 12) {
          bucket.push({ speaker, text: dialogue });
        }
      }
    }

    if (bucket.length > 0) {
      byEp.set(epKey, bucket);
    }
  }

  return byEp;
}

/**
 * Normalizes a dialogue string into alphanumeric word tokens for fuzzy alignment.
 */
function tokenizeForAlignment(text) {
  return text
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

/**
 * Aligns attributed `{ speaker, text }` snippets onto an episode's base transcript lines
 * using exact normalized substring matching and high-threshold Jaccard token similarity.
 */
function graftSpeakerAttributions(episodeLines, attributedSnippets) {
  if (!attributedSnippets || attributedSnippets.length === 0) return 0;

  const lineIndexData = episodeLines.map((line) => {
    const tokens = tokenizeForAlignment(line.text);
    return {
      line,
      joined: tokens.join(' '),
      tokenSet: new Set(tokens),
    };
  });

  let graftedCount = 0;

  for (const snippet of attributedSnippets) {
    if (!snippet.speaker) continue;
    const sTokens = tokenizeForAlignment(snippet.text);
    if (sTokens.length < 4) continue;
    const sJoined = sTokens.join(' ');
    const sSet = new Set(sTokens);

    let bestEntry = null;
    let bestScore = 0;

    for (const entry of lineIndexData) {
      if (entry.line.speaker !== null || entry.tokenSet.size < 4) continue;

      if (
        entry.joined === sJoined ||
        (sJoined.length >= 24 && entry.joined.includes(sJoined)) ||
        (entry.joined.length >= 24 && sJoined.includes(entry.joined))
      ) {
        const lenRatio =
          Math.min(entry.joined.length, sJoined.length) /
          Math.max(entry.joined.length, sJoined.length);
        if (lenRatio >= 0.55 && lenRatio > bestScore) {
          bestScore = lenRatio + 0.5;
          bestEntry = entry;
        }
        continue;
      }

      // Jaccard overlap on token sets
      let intersection = 0;
      for (const tok of sSet) {
        if (entry.tokenSet.has(tok)) intersection += 1;
      }
      if (intersection < 4) continue;
      const union = sSet.size + entry.tokenSet.size - intersection;
      const jaccard = intersection / union;
      if (jaccard >= 0.68 && jaccard > bestScore) {
        bestScore = jaccard;
        bestEntry = entry;
      }
    }

    if (bestEntry) {
      bestEntry.line.speaker = snippet.speaker;
      graftedCount += 1;
    }
  }

  return graftedCount;
}

// ---------------------------------------------------------------------------
// Candidate Quality Heuristics, Mulberry32 PRNG, & Anti-Clustering Scheduler
// ---------------------------------------------------------------------------

const GENERIC_FILLER_REGEX =
  /^(?:yeah|yep|yes|no|nope|okay|ok|alright|all right|right|sure|what|wait|hey|hi|hello|bye|thanks|thank you|sorry|please|oh|uh|um|cool|nine-nine|cheers|boom)[.!?, ]*$/i;

function countWords(text) {
  return text
    .trim()
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w)).length;
}

/**
 * Evaluates whether `lines[i]` qualifies as a high-quality daily starting quote candidate.
 * Enforces:
 *  - 5 <= i < lines.length - 5 (at least 5 lines before and 5 lines after)
 *  - Verified canonical speaker attribution
 *  - 35..220 characters and >= 7 words
 *  - Same-scene immediate neighbors (lines[i - 1] and lines[i + 1])
 *  - Non-generic, high-lexical-variety dialogue (excluding recaps & filler)
 */
function scoreCandidateLine(lines, i, episodeTitle) {
  if (i < 5 || i >= lines.length - 5) return -1;
  const line = lines[i];
  if (!line.speaker || !CANONICAL_CHARACTER_MAP.has(line.speaker)) return -1;

  const text = line.text;
  if (text.length < 35 || text.length > 220) return -1;

  const wordCount = countWords(text);
  if (wordCount < 7) return -1;

  const scene = line.scene ?? 0;
  if ((lines[i - 1].scene ?? 0) !== scene || (lines[i + 1].scene ?? 0) !== scene) {
    return -1;
  }

  if (GENERIC_FILLER_REGEX.test(text)) return -1;
  if (/^previously on\b/i.test(text)) return -1;

  const uniqueWords = new Set(tokenizeForAlignment(text));
  if (uniqueWords.size < 5) return -1;

  // Ensure neighbor context lines are also non-empty dialogue
  for (let delta = -2; delta <= 2; delta += 1) {
    if (!lines[i + delta]?.text || lines[i + delta].text.length < 2) {
      return -1;
    }
  }

  // Quality score favoring crisp 60..165 char lines, attributed neighbors, and expressive dialogue
  let score = 100;
  if (text.length >= 55 && text.length <= 165) score += 25;
  if (lines[i - 1].speaker && lines[i + 1].speaker) score += 15;
  if (/[?!]/.test(text)) score += 8;
  // Mild penalty if line directly repeats the exact multi-word episode title
  const normTitle = normalizeLookupKey(episodeTitle);
  if (normTitle.length >= 6 && normalizeLookupKey(text).includes(normTitle)) {
    score -= 20;
  }

  return score;
}

/**
 * Deterministic 32-bit PRNG `mulberry32` seeded with 20130917.
 */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle(items, seed = PREMIERE_PRNG_SEED) {
  const rng = mulberry32(seed);
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Orders a shuffled candidate pool with a sliding-window anti-clustering pass:
 *  - No same `(season, episode)` within a 10-day window (`d - 9 .. d - 1`)
 *  - No same `season` 3 days in a row (`!(s[d] === s[d-1] && s[d] === s[d-2])`)
 */
function buildAntiClusteredSchedule(shuffledCandidates) {
  const remaining = [...shuffledCandidates];
  const scheduled = [];

  const violatesWindow = (cand, atIndex) => {
    const epKey = `${cand.season}:${cand.episode}`;
    const windowStart = Math.max(0, atIndex - 9);
    for (let k = windowStart; k < atIndex; k += 1) {
      const prev = scheduled[k];
      if (`${prev.season}:${prev.episode}` === epKey) {
        return true;
      }
    }
    if (
      atIndex >= 2 &&
      scheduled[atIndex - 1].season === cand.season &&
      scheduled[atIndex - 2].season === cand.season
    ) {
      return true;
    }
    return false;
  };

  while (remaining.length > 0) {
    const nextIdx = remaining.findIndex((cand) => !violatesWindow(cand, scheduled.length));
    if (nextIdx === -1) {
      // Stop cleanly rather than appending any tail entry that violates anti-clustering invariants
      break;
    }
    const [chosen] = remaining.splice(nextIdx, 1);
    scheduled.push(chosen);
  }

  // Ensure wrap-around boundary (last 9 days -> day 0..8) also respects constraints
  while (scheduled.length > 20) {
    const n = scheduled.length;
    let wrapOk = true;

    // Check 3-in-a-row season across wrap boundary (n-2, n-1, 0) and (n-1, 0, 1)
    if (
      (scheduled[n - 2].season === scheduled[n - 1].season &&
        scheduled[n - 1].season === scheduled[0].season) ||
      (scheduled[n - 1].season === scheduled[0].season &&
        scheduled[0].season === scheduled[1].season)
    ) {
      wrapOk = false;
    }

    // Check 10-day episode uniqueness across wrap boundary
    for (let tail = n - 9; tail < n && wrapOk; tail += 1) {
      const maxHead = 9 - (n - tail);
      for (let head = 0; head <= maxHead; head += 1) {
        if (
          scheduled[tail].season === scheduled[head].season &&
          scheduled[tail].episode === scheduled[head].episode
        ) {
          wrapOk = false;
          break;
        }
      }
    }

    if (wrapOk) break;
    scheduled.pop();
  }

  return scheduled;
}

function packPointer(season, episode, lineIndex) {
  return season * SEASON_MULTIPLIER + episode * EPISODE_MULTIPLIER + lineIndex;
}

// ---------------------------------------------------------------------------
// Main Build Pipeline
// ---------------------------------------------------------------------------

async function main() {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.mkdir(SRC_DATA_DIR, { recursive: true });
  await fs.mkdir(PUBLIC_DATA_DIR, { recursive: true });

  // 1. Load upstream episode metadata & ratings
  const figoEpisodesCsv = (
    await ensureCachedFile('figo_episodes.csv', () =>
      fetchUrlBuffer(
        'https://raw.githubusercontent.com/figo2001/Internship-EDA/main/brooklyn99_episodes.csv',
      ),
    )
  ).toString('utf8');

  const figoImdbCsv = (
    await ensureCachedFile('figo_imdb.csv', () =>
      fetchUrlBuffer(
        'https://raw.githubusercontent.com/figo2001/Internship-EDA/main/brooklyn99_imdb.csv',
      ),
    )
  ).toString('utf8');

  const omdbRawJson = JSON.parse(
    (
      await ensureCachedFile('omdb_raw_results.json', () =>
        fetchUrlBuffer(
          'https://raw.githubusercontent.com/ishikabehera231096/brooklyn99-sql-analytics/main/omdb_raw_results.json',
        ),
      )
    ).toString('utf8'),
  );

  const epRows = parseCsv(figoEpisodesCsv);
  const imdbByKey = new Map(
    parseCsv(figoImdbCsv).map((r) => [`${Number(r.season)}:${Number(r.episode_num)}`, r]),
  );
  const omdbByKey = new Map(
    omdbRawJson.map((r) => [`${Number(r.Season)}:${Number(r.Episode)}`, r]),
  );

  const episodesMeta = epRows.map((row) => {
    const season = Number(row.season);
    const episode = Number(row.episode_num_in_season);
    const key = `${season}:${episode}`;
    const imdbRow = imdbByKey.get(key);
    const omdbRow = omdbByKey.get(key);
    const ratingRaw = Number.parseFloat(imdbRow?.imdb_rating ?? omdbRow?.imdbRating ?? '8.0');

    return {
      season,
      episode,
      code: `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`,
      title: row.title,
      airDate: row.original_air_date,
      director: row.directed_by.replace(/,\s*Jr\./g, ' Jr.'),
      writers: row.written_by,
      imdbRating: Number(ratingRaw.toFixed(1)),
      imdbId: (omdbRow?.imdbID ?? '').replace(/^tt/, ''),
      lineCount: 0,
      speakerAttributionRate: 0,
    };
  });

  // Verify exact 153-episode structure across Seasons 1..8
  if (episodesMeta.length !== 153) {
    throw new Error(`Expected 153 episodes, found ${episodesMeta.length}`);
  }
  for (const [sStr, expectedCount] of Object.entries(EXPECTED_SEASON_COUNTS)) {
    const actual = episodesMeta.filter((e) => e.season === Number(sStr)).length;
    if (actual !== expectedCount) {
      throw new Error(`Season ${sStr} count mismatch: expected ${expectedCount}, got ${actual}`);
    }
  }

  // 2. Load primary & secondary transcript corpora
  const atharvaTarBuf = await ensureCachedFile('atharva.tar.gz', () =>
    fetchUrlBuffer('https://codeload.github.com/atharva-naik/brooklyn99-dataset/tar.gz/refs/heads/main'),
  );
  const atharvaEntries = readTarGzEntries(atharvaTarBuf);
  const atharvaByKey = new Map();
  for (const [entryName, buf] of atharvaEntries.entries()) {
    const m = entryName.match(/dataset\/season-(\d+)\/episode-(\d+)-[^/]+\.json$/);
    if (m) {
      atharvaByKey.set(`${Number(m[1])}:${Number(m[2])}`, JSON.parse(buf.toString('utf8')));
    }
  }

  const hfFdJson = JSON.parse(
    (
      await ensureCachedFile('hf-fd-b99.json', () => {
        const where = encodeURIComponent(`"METADATA" LIKE '%Brooklyn Nine-Nine%'`);
        return fetchUrlBuffer(
          `https://datasets-server.huggingface.co/filter?dataset=sedthh%2Ffd_dialogue&config=default&split=train&where=${where}&offset=0&length=25`,
        );
      })
    ).toString('utf8'),
  );
  const foreverDreamingByKey = new Map();
  for (const item of hfFdJson?.rows ?? []) {
    const meta = JSON.parse(item.row.METADATA);
    const epMatch = String(meta.episode ?? '').match(/^0?(\d+)x0?(\d+)/);
    if (epMatch && item.row.TEXT) {
      foreverDreamingByKey.set(`${Number(epMatch[1])}:${Number(epMatch[2])}`, item.row.TEXT);
    }
  }

  const fandomTranscriptTitles = [
    '48 Hours/Transcript',
    'Admiral Peralta/Transcript',
    "Boyle's Hunch/Transcript",
    'Christmas/Transcript',
    'Coral Palms Pt. 1/Transcript',
    'Coral Palms Pt. 2/Transcript',
    'Halloween/Transcript',
    'Halloween III/Transcript',
    'Halloween IV/Transcript',
    'Johnny and Dora/Transcript',
    'M.E. Time/Transcript',
    'Maximum Security/Transcript',
    'Monster in the Closet/Transcript',
    'New Captain/Transcript',
    'Old School/Transcript',
    'Operation: Broken Feather/Transcript',
    'Paranoia/Transcript',
    'Pilot/Transcript',
    'Pontiac Bandit/Transcript',
    "Sal's Pizza/Transcript",
    'Thanksgiving/Transcript',
    'The Bet/Transcript',
    'The Ebony Falcon/Transcript',
    'The Funeral/Transcript',
    'The Jimmy Jab Games/Transcript',
    'The Last Ride/Transcript',
    'The Negotiation/Transcript',
    'The Night Shift/Transcript',
    'The Oolong Slayer/Transcript',
    'The Slump/Transcript',
    'The Tagger/Transcript',
    'The Therapist/Transcript',
    'The Vulture/Transcript',
  ];

  const fandomTranscriptsJson = JSON.parse(
    (
      await ensureCachedFile('fandom-transcripts.json', () =>
        fetchUrlBuffer(
          `https://brooklyn99.fandom.com/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&titles=${encodeURIComponent(
            fandomTranscriptTitles.join('|'),
          )}&format=json`,
        ),
      )
    ).toString('utf8'),
  );

  const titleNormToKey = new Map();
  for (const ep of episodesMeta) {
    const key = `${ep.season}:${ep.episode}`;
    const norm = normalizeLookupKey(ep.title);
    titleNormToKey.set(norm, key);
    titleNormToKey.set(norm.replace(/\bpart\b/g, 'pt'), key);
  }

  const fandomScriptByKey = new Map();
  for (const page of Object.values(fandomTranscriptsJson?.query?.pages ?? {})) {
    const baseTitle = String(page?.title ?? '').replace(/\/Transcript$/i, '');
    const key = titleNormToKey.get(normalizeLookupKey(baseTitle));
    const wikitext = page?.revisions?.[0]?.slots?.main?.['*'] ?? '';
    if (key && wikitext.length > 500) {
      fandomScriptByKey.set(key, wikitext);
    }
  }

  // Secondary attribution pools: Wikiquote (S1-S8), Fandom {{Dialogue}} quotes, S1-S4 XLSX scripts
  const wikiquoteJson = JSON.parse(
    (
      await ensureCachedFile('wikiquote.json', () => {
        const titles = [
          'Brooklyn Nine-Nine',
          ...Array.from({ length: 8 }, (_, i) => `Brooklyn Nine-Nine (season ${i + 1})`),
        ];
        return fetchUrlBuffer(
          `https://en.wikiquote.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(
            titles.join('|'),
          )}&format=json`,
        );
      })
    ).toString('utf8'),
  );
  const wikiquoteByEp = parseWikiquoteByEpisode(wikiquoteJson, episodesMeta);

  const fandomEpisodesPages = JSON.parse(
    (
      await ensureCachedFile('fandom-episodes.json', async () => {
        const mergedPages = {};
        const queryTitles = [
          ...episodesMeta.map((e) => e.title),
          'The Defense Rests',
          'Coral Palms Pt. 1',
          'Coral Palms Pt. 2',
          'Coral Palms Pt. 3',
          'The Fugitive Pt. 1',
          'The Fugitive Pt. 2',
          'Suicide Squad (Episode)',
          'PB & J',
        ];
        for (let i = 0; i < queryTitles.length; i += 40) {
          const slice = queryTitles.slice(i, i + 40);
          const buf = await fetchUrlBuffer(
            `https://brooklyn99.fandom.com/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&titles=${encodeURIComponent(
              slice.join('|'),
            )}&format=json`,
          );
          Object.assign(mergedPages, JSON.parse(buf.toString('utf8'))?.query?.pages ?? {});
        }
        return Buffer.from(JSON.stringify(mergedPages), 'utf8');
      })
    ).toString('utf8'),
  );
  const fandomQuotesByEp = parseFandomEpisodeQuotes(fandomEpisodesPages, episodesMeta);

  // Load S1-S4 speaker-attributed XLSX rows and build fast 4-gram inverted index for S1-S4 alignment
  const s1s4Buf = await ensureCachedFile('s1s4_scripts.xlsx', () =>
    fetchUrlBuffer(
      'https://raw.githubusercontent.com/RavelLarose/Brooklyn99Scripts-Checkpoint2/master/s1s4_scripts.xlsx',
    ),
  );
  const scriptXlsxBuf = await ensureCachedFile('script.xlsx', () =>
    fetchUrlBuffer(
      'https://raw.githubusercontent.com/RavelLarose/Brooklyn99Scripts-Checkpoint2/master/script.xlsx',
    ),
  );

  const s1s4Snippets = [];
  const gramIndex = new Map();
  for (const buf of [s1s4Buf, scriptXlsxBuf]) {
    for (const row of readXlsxRows(buf).slice(1)) {
      const speaker = normalizeSpeakerName(row[0]);
      const text = cleanDialogueText(row[1]);
      if (!speaker || text.length < 15) continue;
      const tokens = tokenizeForAlignment(text);
      if (tokens.length < 4) continue;
      const idx = s1s4Snippets.length;
      s1s4Snippets.push({ speaker, text, tokens });
      for (let g = 0; g <= Math.min(3, tokens.length - 3); g += 1) {
        const gram = `${tokens[g]} ${tokens[g + 1]} ${tokens[g + 2]}`;
        const list = gramIndex.get(gram) ?? [];
        list.push(idx);
        gramIndex.set(gram, list);
      }
    }
  }

  // 3. Compile transcripts across all 153 episodes
  const seasonBundles = new Map();
  for (let s = 1; s <= 8; s += 1) {
    seasonBundles.set(s, { season: s, episodes: [] });
  }

  const characterLineCounts = new Map();

  for (const ep of episodesMeta) {
    const key = `${ep.season}:${ep.episode}`;
    let lines = [];
    const partialAttributedSnippets = [];

    // Check full speaker-attributed scripts first (Fandom /Transcript & Forever Dreaming)
    if (fandomScriptByKey.has(key)) {
      const parsedFandom = parseAttributedScript(fandomScriptByKey.get(key), {
        allowMultilineContinuation: false,
      });
      if (parsedFandom.length >= 140) {
        lines = parsedFandom;
      } else {
        partialAttributedSnippets.push(...parsedFandom.filter((l) => l.speaker));
      }
    }

    if (lines.length === 0 && foreverDreamingByKey.has(key)) {
      const parsedFd = parseAttributedScript(foreverDreamingByKey.get(key), {
        allowMultilineContinuation: true,
      });
      if (parsedFd.length >= 140) {
        lines = parsedFd;
      } else {
        partialAttributedSnippets.push(...parsedFd.filter((l) => l.speaker));
      }
    }

    // Fallback to full episode base transcript (atharva-naik or OpenSubtitles BluRay SDH .srt)
    if (lines.length === 0) {
      if (atharvaByKey.has(key)) {
        const parsedAtharva = parseAtharvaLines(atharvaByKey.get(key));
        if (parsedAtharva.length >= 100) {
          lines = parsedAtharva;
        }
      }
      if (lines.length === 0) {
        const srtBuf = await ensureCachedFile(`opensubtitles-srt/${ep.code}.srt`, async () => {
          const searchBuf = await fetchUrlBuffer(
            `https://rest.opensubtitles.org/search/imdbid-${ep.imdbId}/sublanguageid-eng`,
            { 'User-Agent': OS_UA, 'X-User-Agent': OS_UA },
          );
          const items = JSON.parse(searchBuf.toString('utf8'));
          const best = items
            .filter((i) => i.SubFormat === 'srt')
            .sort((a, b) => {
              const score = (x) =>
                (/bluray.*btn/i.test(x.SubFileName) && x.SubHearingImpaired === '1' ? 30 : 0) +
                (/bluray/i.test(x.SubFileName) ? 15 : 0) +
                (x.SubHearingImpaired === '1' ? 10 : 0);
              return score(b) - score(a);
            });
          for (const cand of best.slice(0, 3)) {
            const gz = await fetchUrlBuffer(cand.SubDownloadLink, { 'User-Agent': OS_UA });
            const srt = zlib.gunzipSync(gz).toString('utf8');
            if (srt.length > 2000) return Buffer.from(srt, 'utf8');
          }
          throw new Error(`No valid SRT subtitle found for ${ep.code}`);
        });
        lines = parseSrtTranscript(srtBuf.toString('utf8'));
      }

      // Graft episode-specific speaker attributions from partial scripts, Wikiquote, and Fandom {{Dialogue}}
      const epSnippets = [
        ...partialAttributedSnippets,
        ...(wikiquoteByEp.get(key) ?? []),
        ...(fandomQuotesByEp.get(key) ?? []),
      ];

      // For Seasons 1-4, also gather candidate matches from the S1-S4 XLSX 3-gram index
      if (ep.season <= 4) {
        const hitIds = new Set();
        for (const l of lines) {
          const toks = tokenizeForAlignment(l.text);
          for (let g = 0; g <= Math.min(2, toks.length - 3); g += 1) {
            const gram = `${toks[g]} ${toks[g + 1]} ${toks[g + 2]}`;
            for (const id of gramIndex.get(gram) ?? []) {
              hitIds.add(id);
            }
          }
        }
        for (const id of hitIds) {
          epSnippets.push(s1s4Snippets[id]);
        }
      }

      graftSpeakerAttributions(lines, epSnippets);
    }

    // Re-index cleanly 0..N-1 and compute attribution telemetry
    lines = lines.map((line, index) => ({
      index,
      speaker: line.speaker ?? null,
      text: line.text,
      scene: line.scene ?? 0,
    }));

    if (lines.length < 40) {
      throw new Error(`Transcript too short for ${ep.code} (${ep.title}): ${lines.length} lines`);
    }

    let attributedLines = 0;
    for (const line of lines) {
      if (line.speaker) {
        attributedLines += 1;
        characterLineCounts.set(line.speaker, (characterLineCounts.get(line.speaker) ?? 0) + 1);
      }
    }

    ep.lineCount = lines.length;
    ep.speakerAttributionRate = Number((attributedLines / lines.length).toFixed(4));

    seasonBundles.get(ep.season).episodes.push({
      season: ep.season,
      episode: ep.episode,
      title: ep.title,
      lines,
    });
  }

  // 4. Build sorted Character Catalog (src/data/characters.json)
  // Include all defined characters (sorted by attributed lineCount desc, then canonical asc)
  const charactersCatalog = CHARACTER_DEFINITIONS.map((def) => ({
    canonical: def.canonical,
    fullName: def.fullName,
    aliases: def.aliases,
    lineCount: characterLineCounts.get(def.canonical) ?? 0,
  })).toSorted((a, b) => b.lineCount - a.lineCount || a.canonical.localeCompare(b.canonical));

  // 5. Select high-quality, non-overlapping speaker-attributed candidates across all seasons
  const MAX_CANDIDATES_PER_EPISODE = 10;
  const MIN_LINE_SPACING_IN_EPISODE = 6;
  const candidatePool = [];

  for (const ep of episodesMeta) {
    const epTranscript = seasonBundles
      .get(ep.season)
      .episodes.find((item) => item.episode === ep.episode);
    const lines = epTranscript.lines;

    const scored = [];
    for (let i = 5; i < lines.length - 5; i += 1) {
      const score = scoreCandidateLine(lines, i, ep.title);
      if (score > 0) {
        scored.push({
          season: ep.season,
          episode: ep.episode,
          lineIndex: i,
          score,
          packed: packPointer(ep.season, ep.episode, i),
        });
      }
    }

    // Greedily pick top-scoring candidates spaced >= 6 lines apart within the episode
    scored.sort((a, b) => b.score - a.score || a.lineIndex - b.lineIndex);
    const chosenIndices = [];
    for (const cand of scored) {
      if (chosenIndices.length >= MAX_CANDIDATES_PER_EPISODE) break;
      if (chosenIndices.every((idx) => Math.abs(idx - cand.lineIndex) >= MIN_LINE_SPACING_IN_EPISODE)) {
        chosenIndices.push(cand.lineIndex);
        candidatePool.push(cand);
      }
    }
  }

  // 6. Deterministic mulberry32(20130917) shuffle + sliding-window anti-clustering pass
  const shuffled = deterministicShuffle(candidatePool, PREMIERE_PRNG_SEED);
  const scheduled = buildAntiClusteredSchedule(shuffled);
  const packedSchedule = scheduled.map((c) => c.packed);

  if (packedSchedule.length < 365) {
    throw new Error(
      `Expected at least 365 daily puzzles after anti-clustering, produced ${packedSchedule.length}`,
    );
  }

  // 7. Write generated artifacts
  const cleanEpisodesOutput = episodesMeta.map(({ imdbId: _unused, ...rest }) => rest);

  await fs.writeFile(
    path.join(SRC_DATA_DIR, 'episodes.json'),
    `${JSON.stringify(cleanEpisodesOutput, null, 2)}\n`,
    'utf8',
  );

  await fs.writeFile(
    path.join(SRC_DATA_DIR, 'characters.json'),
    `${JSON.stringify(charactersCatalog, null, 2)}\n`,
    'utf8',
  );

  for (const [season, bundle] of seasonBundles.entries()) {
    await fs.writeFile(
      path.join(PUBLIC_DATA_DIR, `season-${season}.json`),
      `${JSON.stringify(bundle)}\n`,
      'utf8',
    );
  }

  await fs.writeFile(
    path.join(PUBLIC_DATA_DIR, 'puzzles.json'),
    `${JSON.stringify(packedSchedule, null, 2)}\n`,
    'utf8',
  );

  // Print build verification summary
  const totalLines = cleanEpisodesOutput.reduce((sum, ep) => sum + ep.lineCount, 0);
  const totalAttributed = [...characterLineCounts.values()].reduce((sum, n) => sum + n, 0);
  const seasonsInSchedule = new Map();
  const uniqueEpisodesInSchedule = new Set();
  for (const item of scheduled) {
    seasonsInSchedule.set(item.season, (seasonsInSchedule.get(item.season) ?? 0) + 1);
    uniqueEpisodesInSchedule.add(`${item.season}:${item.episode}`);
  }

  console.log('=== Brooklyn Nine-Nine Dataset Build Summary ===');
  console.log(`Seasons compiled:           8`);
  console.log(`Episodes compiled:          ${cleanEpisodesOutput.length}`);
  console.log(`Total dialogue lines:       ${totalLines}`);
  console.log(`Speaker-attributed lines:   ${totalAttributed}`);
  console.log(`Canonical characters:       ${charactersCatalog.length}`);
  console.log(`Qualified candidate pool:   ${candidatePool.length}`);
  console.log(`Anti-clustered schedule:    ${packedSchedule.length} daily cases`);
  console.log(`Unique episodes in puzzles: ${uniqueEpisodesInSchedule.size}`);
  console.log(
    `Puzzles per season:         ${JSON.stringify(Object.fromEntries([...seasonsInSchedule.entries()].sort((a, b) => a[0] - b[0])))}`,
  );
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Dataset build failed:', err);
    process.exitCode = 1;
  });
}
