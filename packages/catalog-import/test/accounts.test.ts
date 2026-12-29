import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { startOver } from './database.ts';

const ANA = '00000000-0000-0000-0000-00000000000a';
const BEN = '00000000-0000-0000-0000-00000000000b';
const CAT = '00000000-0000-0000-0000-00000000000c';
const MOD = '00000000-0000-0000-0000-00000000000d';

// Needs an empty throwaway Postgres database, so it only runs when given one.
const url = process.env.TEST_DATABASE_URL;
test('accounts, reviews, blocks and reports', { skip: !url && 'set TEST_DATABASE_URL to run' }, async (t) => {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  t.after(() => db.end());
  await startOver(db);
  await db.query(`
    insert into auth.users values ('${ANA}'), ('${BEN}'), ('${CAT}');
    insert into books (title) values ('Dune');
    insert into screen_titles (media_type, tmdb_id, title, original_title, tmdb_status) values
      ('movie', 1, 'Dune', 'Dune', 'Released'), ('movie', 2, 'Dune: Part Nine', 'Dune: Part Nine', 'Planned');
    insert into adaptations (book_id, screen_title_id, status, link_source) values (1, 1, 'released', 'manual'), (1, 2, 'confirmed', 'manual')`);

  /** Runs one query the way the API would for this person, or for a guest. */
  async function as(person: string | null, sql: string, values: unknown[] = []) {
    await db.query('begin');
    try {
      await db.query(`select set_config('request.uid', $1, true)`, [person ?? '']);
      await db.query(`set local role ${person ? 'authenticated' : 'anon'}`);
      const result = await db.query(sql, values);
      await db.query('commit');
      return result.rows[0]?.answer;
    } catch (error) {
      await db.query('rollback');
      throw error;
    }
  }
  const reviews = (person: string | null) => as(person, 'select get_reviews(1) as answer');
  const denied = (person: string | null, sql: string) => assert.rejects(as(person, sql), /permission denied|row-level security/, sql);

  await t.test('usernames', async () => {
    assert.equal(await as(ANA, 'select get_me() as answer'), null);
    await as(ANA, `select save_profile('Ana_Reads', 'Hi')`);
    await assert.rejects(as(BEN, `select save_profile('ana_reads')`), { code: '23505' });
    for (const bad of ['ab', 'has space', 'Admin', 'a'.repeat(21)]) await assert.rejects(as(BEN, 'select save_profile($1)', [bad]), { code: '23514' });
    await as(BEN, `select save_profile(' ben ')`);
    await as(CAT, `select save_profile('cat')`);
    await as(ANA, `select save_profile('Ana', 'Hello')`);
    assert.deepEqual(await as(ANA, 'select get_me() as answer'), { username: 'Ana', bio: 'Hello', is_moderator: false });
    await denied(null, `select save_profile('guest')`);
    await denied(ANA, `insert into profiles (id, username) values (gen_random_uuid(), 'other')`);
    await as(ANA, `update profiles set bio = 'hacked' where username = 'ben'`);
    assert.equal((await as(null, `select get_profile('BEN') as answer`)).bio, '');
  });

  await t.test('ratings and reviews', async () => {
    await as(ANA, `select save_review(1, 5, 'Loved it', true)`);
    await as(ANA, 'select save_review(1, 4)');
    await as(BEN, 'select save_review(1, 1)');
    const seen = await reviews(null);
    assert.deepEqual([seen.rating, seen.is_open, seen.mine, seen.total], [{ average: 2.5, count: 2 }, true, null, 1]);
    assert.deepEqual([seen.items[0].username, seen.items[0].stars, seen.items[0].body, seen.items[0].has_spoilers], ['Ana', 4, 'Loved it', true]);
    const own = await reviews(ANA);
    assert.deepEqual([own.mine.body, own.total], ['Loved it', 0]);
    assert.equal((await as(null, 'select get_reviews(2) as answer')).is_open, false);
    await denied(ANA, 'select save_review(2, 5)');
    await denied(null, 'select save_review(1, 5)');
    await assert.rejects(as(ANA, 'select save_review(1, 6)'), { code: '23514' });
    await denied(ANA, `insert into reviews (user_id, screen_title_id, stars) values ('${CAT}', 1, 1)`);
    await denied(ANA, 'update reviews set is_removed = false');
    await as(BEN, `delete from reviews where user_id = '${ANA}'`);
    await as(BEN, `update reviews set stars = 1`);
    assert.equal((await reviews(null)).rating.average, 2.5);
    const profile = await as(BEN, `select get_profile('ana') as answer`);
    assert.deepEqual([profile.total, profile.written, profile.is_me, profile.items[0].title.title], [1, 1, false, 'Dune']);
  });

  await t.test('blocking hides both people from each other, not the rating', async () => {
    await as(BEN, `select save_review(1, 1, 'Hated it')`);
    await as(ANA, `select block_user('${BEN}')`);
    await as(ANA, `select block_user('${BEN}')`);
    assert.deepEqual([(await reviews(ANA)).total, (await reviews(BEN)).total, (await reviews(CAT)).total], [0, 0, 2]);
    assert.equal((await reviews(BEN)).rating.count, 2);
    assert.equal(await as(BEN, `select get_profile('ana') as answer`), null);
    const blocked = await as(ANA, `select get_profile('ben') as answer`);
    assert.deepEqual([blocked.is_blocked, blocked.total], [true, 0]);
    assert.deepEqual(await as(ANA, 'select get_blocked() as answer'), [{ id: BEN, username: 'ben' }]);
    assert.deepEqual(await as(BEN, 'select get_blocked() as answer'), []);
    await as(BEN, `select unblock_user('${BEN}')`);
    assert.equal((await reviews(ANA)).total, 0);
    await as(ANA, `select unblock_user('${BEN}')`);
    assert.equal((await reviews(ANA)).total, 1);
  });

  await t.test('reports keep a copy and stay private', async () => {
    const id = (await reviews(CAT)).items.find((r: { username: string }) => r.username === 'ben').id;
    await as(CAT, `select report_user('${BEN}', ${id}, 'hate', 'Look')`);
    await as(CAT, `select report_user('${BEN}', ${id}, 'spam')`);
    await as(CAT, `select report_user('${BEN}', null, 'creepy')`);
    await as(CAT, `select report_user('${ANA}', ${id}, 'spam')`);
    await assert.rejects(as(CAT, `select report_user('${CAT}', null, 'spam')`), { code: '42501' });
    await denied(null, `select report_user('${BEN}', null, 'spam')`);
    await denied(CAT, 'select * from reports');
    await as(BEN, 'select delete_review(1)');
    const { rows } = await db.query('select reported_username, review_id, review_body, reason from reports order by id');
    assert.deepEqual(rows, [
      { reported_username: 'ben', review_id: null, review_body: 'Hated it', reason: 'hate' },
      { reported_username: 'ben', review_id: null, review_body: null, reason: 'creepy' },
    ]);
  });

  await t.test('a removed review is gone for others and stays put for its writer', async () => {
    await db.query(`update reviews set is_removed = true where user_id = '${ANA}'`);
    const seen = await reviews(CAT);
    assert.deepEqual([seen.total, seen.rating], [0, { average: null, count: 0 }]);
    assert.equal((await reviews(ANA)).mine.is_removed, true);
    await as(ANA, 'select delete_review(1)');
    await denied(ANA, `select save_review(1, 5, 'Again')`);
    assert.equal((await reviews(ANA)).mine.body, 'Loved it');
  });

  await t.test('only moderators handle reports', async () => {
    for (const sql of ['select get_reports()', 'select get_banned()', 'select dismiss_reports(array[1])', 'select set_review_removed(1, true)', `select set_banned('${BEN}', true)`]) {
      await assert.rejects(as(null, sql), { code: '42501' }, sql);
      await assert.rejects(as(CAT, sql), { code: '42501' }, sql);
    }
    await denied(CAT, `insert into private.moderators values ('${CAT}')`);
    await denied(CAT, 'select * from private.bans');

    await db.query(`insert into auth.users values ('${MOD}')`);
    await as(MOD, `select save_profile('Boss')`);
    await db.query(`insert into private.moderators values ('${MOD}')`);
    assert.equal((await as(MOD, 'select get_me() as answer')).is_moderator, true);
  });

  const queue = (handled = false) => as(MOD, 'select get_reports($1) as answer', [handled]);

  await t.test('reports about the same thing come together', async () => {
    await as(ANA, `select report_user('${BEN}', null, 'spam')`);
    const { total, items } = await queue();
    assert.equal(total, 2);
    const [review, profile] = items;
    // Ben deleted the review, so all that is left is the copy.
    assert.deepEqual([review.is_review, review.review, review.reports[0].body, review.reports[0].reporter], [true, null, 'Hated it', 'cat']);
    assert.deepEqual([profile.is_review, profile.username, profile.reports.map((r: { reason: string }) => r.reason)], [false, 'ben', ['creepy', 'spam']]);
    assert.equal((await as(MOD, 'select get_reports(false, 1, 1) as answer')).items[0].id, profile.id);

    await as(MOD, 'select dismiss_reports($1)', [[review.reports[0].id]]);
    assert.deepEqual([(await queue()).total, (await queue(true)).total], [1, 1]);
  });

  await t.test('taking a review down and putting it back', async () => {
    await as(CAT, `select save_review(1, 2, 'Rude words')`);
    const { id } = (await reviews(BEN)).items[0];
    await as(BEN, `select report_user('${CAT}', ${id}, 'harassment')`);
    const found = (await queue()).items[1];
    assert.deepEqual([found.review.body, found.review.title.title, found.person.removed], ['Rude words', 'Dune', 0]);
    await as(MOD, `select set_review_removed(${id}, true)`);
    assert.deepEqual([(await reviews(BEN)).total, (await reviews(CAT)).mine.is_removed, (await queue()).total], [0, true, 1]);
    assert.equal((await queue(true)).items[0].person.removed, 1);
    await as(MOD, `select set_review_removed(${id}, false)`);
    assert.equal((await reviews(BEN)).total, 1);
  });

  await t.test('a ban hides someone and stops them, until it is lifted', async () => {
    await as(MOD, `select set_banned('${CAT}', true)`);
    const seen = await reviews(null);
    assert.deepEqual([seen.total, seen.rating.count], [0, 0]);
    assert.equal(await as(null, `select get_profile('cat') as answer`), null);
    // Still signed in, but nothing works.
    for (const sql of ['select save_review(1, 5)', `select save_profile('new_cat')`, `select report_user('${BEN}', null, 'spam')`, 'select delete_account()']) {
      await assert.rejects(as(CAT, sql), { code: '42501' }, sql);
    }
    await as(CAT, 'select delete_review(1)');
    assert.deepEqual((await as(MOD, 'select get_banned() as answer')).map((p: { username: string }) => p.username), ['cat']);
    const until = `select banned_until > now() + interval '50 years' as banned from auth.users where id = '${CAT}'`;
    assert.equal((await db.query(until)).rows[0].banned, true);

    await as(MOD, `select set_banned('${CAT}', false)`);
    assert.equal((await reviews(null)).items[0].body, 'Rude words');
    assert.equal((await db.query(until)).rows[0].banned, null);
    await as(CAT, 'select save_review(1, 3)');

    await as(MOD, `select set_banned('${BEN}', true)`);
    assert.equal((await queue()).total, 0);
    await as(MOD, `select set_banned('${BEN}', false)`);
    await assert.rejects(as(MOD, `select set_banned('${MOD}', true)`), { code: '42501' });
  });

  await t.test('deleting an account takes everything with it', async () => {
    await denied(null, 'select delete_account()');
    await as(BEN, 'select delete_account()');
    const { rows } = await db.query(`select (select count(*)::int from auth.users) as users, (select count(*)::int from profiles) as profiles,
      (select count(*)::int from reports where reported_id is null and reported_username = 'ben') as reports`);
    assert.deepEqual(rows[0], { users: 3, profiles: 3, reports: 3 });
  });
});
