import type { Cache } from './cache.ts';
import { chunk, fetchJson, mapPool, RateLimiter } from './http.ts';
import type { MediaType, WikidataLink, WikidataSource } from './types.ts';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const limiter = new RateLimiter(3);

type Row = Record<string, string | undefined>;

async function query(sparql: string): Promise<Row[]> {
  const json = await fetchJson(
    ENDPOINT,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json' },
      body: new URLSearchParams({ query: sparql }).toString(),
    },
    limiter,
  );
  return json.results.bindings.map((binding: Record<string, { value: string }>) =>
    Object.fromEntries(Object.entries(binding).map(([key, cell]) => [key, cell.value])),
  );
}

const qid = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1);

/** Every "based on" (P144) link whose film or show has a TMDB ID. */
export async function fetchLinks(cache: Cache, maxAgeDays: number): Promise<WikidataLink[]> {
  const out: WikidataLink[] = [];
  for (const [mediaType, property] of [['movie', 'P4947'], ['tv', 'P4983']] as [MediaType, string][]) {
    const key = `links:${mediaType}`;
    let links = cache.get<WikidataLink[]>(key, maxAgeDays);
    if (!links) {
      const rows = await query(`SELECT ?work ?source ?tmdb WHERE { ?work wdt:${property} ?tmdb ; wdt:P144 ?source . }`);
      links = rows
        // "Unknown value" is stored as a blank node, which is not an item.
        .filter((row) => /\/Q\d+$/.test(row.source!) && /^\d+$/.test(row.tmdb!))
        .map((row) => ({ workId: qid(row.work!), sourceId: qid(row.source!), mediaType, tmdbId: Number(row.tmdb) }));
      cache.set(key, links);
    }
    out.push(...links);
  }
  return out;
}

// Titles are read in English first, then "mul" (one label for all languages),
// then the languages most books here are written in.
const LANGUAGES = ['en', 'mul', 'fr', 'de', 'es', 'it', 'pt', 'sv', 'nl', 'pl', 'ru', 'ja', 'ko', 'zh', 'hi', 'tr', 'da', 'nb', 'fi', 'cs', 'hu'];

export function pickLabel(labels: Map<string, string>): string | null {
  for (const language of LANGUAGES) {
    const label = labels.get(language);
    if (label) return label;
  }
  return null;
}

/** Title, author, form, year and Open Library ID for each source item. */
export async function fetchSources(cache: Cache, ids: string[], maxAgeDays: number): Promise<Map<string, WikidataSource>> {
  const missing = ids.filter((id) => !cache.get(`source:${id}`, maxAgeDays));
  const languages = LANGUAGES.map((l) => `"${l}"`).join(',');
  await mapPool(chunk(missing, 250), 3, async (batch) => {
    const values = `VALUES ?s { ${batch.map((id) => `wd:${id}`).join(' ')} }`;
    const facts = await query(`SELECT ?s ?p ?v WHERE { ${values}
      { ?s wdt:P31 ?v BIND("type" AS ?p) } UNION { ?s wdt:P7937 ?v BIND("form" AS ?p) }
      UNION { ?s wdt:P648 ?v BIND("ol" AS ?p) } UNION { ?s wdt:P577 ?v BIND("date" AS ?p) }
      UNION { ?s wdt:P1476 ?v BIND("original" AS ?p) } UNION { ?s wdt:P2093 ?v BIND("authorName" AS ?p) } }`);
    const labels = await query(`SELECT ?s ?a ?l WHERE { ${values}
      { ?s rdfs:label ?l } UNION { ?s wdt:P50 ?a . ?a rdfs:label ?l }
      FILTER(LANG(?l) IN (${languages})) }`.replace('?s ?a ?l', '?s ?a ?l (LANG(?l) AS ?lang)'));

    const byId = new Map(batch.map((id) => [id, { facts: [] as Row[], labels: new Map<string, string>(), authors: new Map<string, Map<string, string>>() }]));
    for (const row of facts) byId.get(qid(row.s!))!.facts.push(row);
    for (const row of labels) {
      const entry = byId.get(qid(row.s!))!;
      if (!row.a) {
        entry.labels.set(row.lang!, row.l!);
      } else {
        const author = entry.authors.get(row.a) ?? new Map<string, string>();
        entry.authors.set(row.a, author.set(row.lang!, row.l!));
      }
    }
    for (const [id, entry] of byId) {
      const values = (name: string) => [...new Set(entry.facts.filter((r) => r.p === name).map((r) => r.v!))];
      const years = values('date').map((d) => Number(/^(-?\d+)-/.exec(d)?.[1])).filter(Number.isFinite);
      const title = pickLabel(entry.labels) ?? values('original')[0] ?? null;
      const authors = [...entry.authors.values()].map(pickLabel).filter((name): name is string => !!name);
      const source: WikidataSource = {
        id,
        title,
        altTitles: [...new Set([...values('original'), ...entry.labels.values()])].filter((t) => t !== title),
        authors: [...new Set([...authors, ...values('authorName')])],
        types: values('type').map(qid),
        forms: values('form').map(qid),
        year: years.length ? Math.min(...years) : null,
        openLibraryIds: values('ol').filter((ol) => /^OL\d+W$/.test(ol)),
      };
      cache.set(`source:${id}`, source);
    }
  });
  return new Map(ids.map((id) => [id, cache.get<WikidataSource>(`source:${id}`, maxAgeDays)!]));
}

/** English names of Wikidata classes, for working out which count as books. */
export async function fetchTypeNames(ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const batch of chunk(ids, 400)) {
    const rows = await query(`SELECT ?t ?l WHERE { VALUES ?t { ${batch.map((id) => `wd:${id}`).join(' ')} } ?t rdfs:label ?l FILTER(LANG(?l) = "en") }`);
    for (const row of rows) names.set(qid(row.t!), row.l!);
  }
  return names;
}
