import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isBook } from '../src/classify.ts';
import { normalize, sameAuthor, sameTitle } from '../src/match.ts';
import { pickBook, plainTitle } from '../src/openlibrary.ts';
import { toStatus } from '../src/status.ts';
import { toTitle } from '../src/tmdb.ts';
import { pickLabel } from '../src/wikidata.ts';
import type { OpenLibraryWork } from '../src/types.ts';

const TODAY = '2026-12-28';

test('a movie is released only once its date has passed', () => {
  const movie = (tmdbStatus: string, date: string | null) => toStatus({ mediaType: 'movie', tmdbStatus, date }, TODAY);
  assert.equal(movie('Released', '2026-12-28'), 'released');
  assert.equal(movie('Released', '2027-01-13'), 'in_production');
  assert.equal(movie('Released', null), 'released');
  assert.equal(movie('Rumored', null), 'rumored');
  assert.equal(movie('Planned', '2028-01-01'), 'confirmed');
  assert.equal(movie('Post Production', '2027-03-01'), 'in_production');
  assert.equal(movie('Canceled', null), 'canceled');
});

test('a show that aired stays released, even when canceled or filming again', () => {
  const show = (tmdbStatus: string, date: string | null) => toStatus({ mediaType: 'tv', tmdbStatus, date }, TODAY);
  assert.equal(show('Canceled', '2020-01-01'), 'released');
  assert.equal(show('In Production', '2025-01-01'), 'released');
  assert.equal(show('Canceled', null), 'canceled');
  assert.equal(show('Planned', null), 'confirmed');
  assert.equal(show('Returning Series', '2027-02-01'), 'in_production');
});

test('novels count as books; plays, manga and characters do not', () => {
  assert.equal(isBook({ types: ['Q7725634'], forms: ['Q8261'] }), true);
  assert.equal(isBook({ types: ['Q7725634'], forms: [] }), true);
  assert.equal(isBook({ types: ['Q7725634'], forms: ['Q25379'] }), false);
  assert.equal(isBook({ types: ['Q21198342', 'Q277759'], forms: [] }), false);
  assert.equal(isBook({ types: ['Q15632617'], forms: [] }), false);
  assert.equal(isBook({ types: [], forms: [] }), false);
});

test('titles match across case, accents, punctuation and a leading article', () => {
  assert.ok(sameTitle('The Time Traveler’s Wife', "Time traveler's wife"));
  assert.ok(sameTitle('Les Misérables', 'Les Miserables'));
  assert.equal(normalize('三体'), '三体');
  assert.ok(!sameTitle('Dune', 'Dune Messiah'));
  assert.ok(!sameTitle('!!!', '???'));
  assert.equal(normalize('A'), 'a');
});

test('authors match across initials and name order, not on surname alone', () => {
  assert.ok(sameAuthor('J.K. Rowling', 'J. K. Rowling'));
  assert.ok(sameAuthor('JK Rowling', 'J. K. Rowling'));
  assert.ok(sameAuthor('Liu Cixin', 'Cixin Liu'));
  assert.ok(sameAuthor('Philip Dick', 'Philip K. Dick'));
  assert.ok(sameAuthor('H.G. Wells', 'Herbert George Wells'));
  assert.ok(!sameAuthor('Stephen King', 'Tabitha King'));
  assert.ok(!sameAuthor('King', 'Stephen King'));
});

const work = (key: string, title: string, author: string, editions: number): OpenLibraryWork => ({ key, title, authors: [author], coverId: null, year: null, editions });

test('the most published exact match wins, and a different title is only suggested', () => {
  const works = [
    work('OL1W', 'Verity', 'Colleen Hoover', 1),
    work('OL2W', 'Verity', 'Colleen Hoover', 27),
    work('OL3W', 'Verity', 'Somebody Else', 90),
    work('OL4W', 'Verity / It Ends with Us', 'Colleen Hoover', 50),
  ];
  assert.equal(pickBook({ titles: ['Verity'], authors: ['Colleen Hoover'] }, works).match?.key, 'OL2W');
  const near = pickBook({ titles: ['Verity'], authors: ['Colleen Hoover'] }, works.slice(3));
  assert.equal(near.match, null);
  assert.deepEqual(near.near.map((w) => w.key), ['OL4W']);
});

test('library wording around a title is ignored', () => {
  assert.equal(plainTitle('Hippopotamus, The'), 'Hippopotamus');
  assert.equal(plainTitle('Sunburn: A Novel'), 'Sunburn');
  assert.equal(plainTitle('Emma (Penguin Classics)'), 'Emma');
  assert.equal(plainTitle('(Untitled)'), '(Untitled)');
  assert.equal(plainTitle('Das Experiment Black Box'), 'Das Experiment Black Box');
});

test('names fall back from English to the shared label, then other languages', () => {
  assert.equal(pickLabel(new Map([['mul', 'Dune'], ['fr', 'Dune (roman)']])), 'Dune');
  assert.equal(pickLabel(new Map([['ja', '砂の惑星']])), '砂の惑星');
  assert.equal(pickLabel(new Map()), null);
});

test('TMDB shows are read from their own field names', () => {
  const show = toTitle('tv', {
    id: 1, name: 'Show', original_name: 'Show', status: 'Ended', first_air_date: '', genres: [{ name: 'Drama' }],
    created_by: [{ name: 'Creator' }], number_of_seasons: 2, number_of_episodes: 16, external_ids: {},
    aggregate_credits: {
      cast: [{ name: 'Actor', roles: [{ character: 'Hero' }] }],
      crew: [{ name: 'Novelist', jobs: [{ job: 'Writer' }, { job: 'Book' }] }, { name: 'Writer', jobs: [{ job: 'Writer' }] }],
    },
  });
  assert.equal(show.date, null);
  assert.deepEqual(show.directors, ['Creator']);
  assert.deepEqual(show.sourceAuthors, ['Novelist']);
  assert.deepEqual(show.cast, [{ name: 'Actor', character: 'Hero' }]);
  assert.equal(show.episodes, 16);
});
