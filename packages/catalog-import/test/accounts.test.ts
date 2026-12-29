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
test('accounts, reviews, threads, blocks and reports', { skip: !url && 'set TEST_DATABASE_URL to run' }, async (t) => {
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
    await as(CAT, `select report_user('${BEN}', 'hate', 'Look', ${id})`);
    await as(CAT, `select report_user('${BEN}', 'spam', reported_review => ${id})`);
    await as(CAT, `select report_user('${BEN}', 'creepy')`);
    await as(CAT, `select report_user('${ANA}', 'spam', reported_review => ${id})`);
    await assert.rejects(as(CAT, `select report_user('${CAT}', 'spam')`), { code: '42501' });
    await denied(null, `select report_user('${BEN}', 'spam')`);
    await denied(CAT, 'select * from reports');
    await as(BEN, 'select delete_review(1)');
    const { rows } = await db.query('select reported_username, kind, review_id, body, reason from reports order by id');
    assert.deepEqual(rows, [
      { reported_username: 'ben', kind: 'review', review_id: null, body: 'Hated it', reason: 'hate' },
      { reported_username: 'ben', kind: 'profile', review_id: null, body: null, reason: 'creepy' },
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
    for (const sql of ['select get_reports()', 'select get_banned()', 'select dismiss_reports(array[1])', `select set_removed('review', 1, true)`, `select set_banned('${BEN}', true)`]) {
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
    await as(ANA, `select report_user('${BEN}', 'spam')`);
    const { total, items } = await queue();
    assert.equal(total, 2);
    const [review, profile] = items;
    // Ben deleted the review, so all that is left is the copy.
    assert.deepEqual([review.kind, review.post, review.reports[0].body, review.reports[0].reporter], ['review', null, 'Hated it', 'cat']);
    assert.deepEqual([profile.kind, profile.username, profile.reports.map((r: { reason: string }) => r.reason)], ['profile', 'ben', ['creepy', 'spam']]);
    assert.equal((await as(MOD, 'select get_reports(false, 1, 1) as answer')).items[0].id, profile.id);

    await as(MOD, 'select dismiss_reports($1)', [[review.reports[0].id]]);
    assert.deepEqual([(await queue()).total, (await queue(true)).total], [1, 1]);
  });

  await t.test('taking a review down and putting it back', async () => {
    await as(CAT, `select save_review(1, 2, 'Rude words')`);
    const { id } = (await reviews(BEN)).items[0];
    await as(BEN, `select report_user('${CAT}', 'harassment', reported_review => ${id})`);
    const found = (await queue()).items[1];
    assert.deepEqual([found.post.body, found.post.title.title, found.person.removed], ['Rude words', 'Dune', 0]);
    await as(MOD, `select set_removed('review', ${id}, true)`);
    assert.deepEqual([(await reviews(BEN)).total, (await reviews(CAT)).mine.is_removed, (await queue()).total], [0, true, 1]);
    assert.equal((await queue(true)).items[0].person.removed, 1);
    await as(MOD, `select set_removed('review', ${id}, false)`);
    assert.equal((await reviews(BEN)).total, 1);
  });

  await t.test('a ban hides someone and stops them, until it is lifted', async () => {
    await as(MOD, `select set_banned('${CAT}', true)`);
    const seen = await reviews(null);
    assert.deepEqual([seen.total, seen.rating.count], [0, 0]);
    assert.equal(await as(null, `select get_profile('cat') as answer`), null);
    // Still signed in, but nothing works.
    for (const sql of ['select save_review(1, 5)', `select save_profile('new_cat')`, `select report_user('${BEN}', 'spam')`, 'select delete_account()']) {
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

  await t.test('threads and replies', async () => {
    const thread = (person: string | null, id: number) => as(person, 'select get_thread($1) as answer', [id]);
    const threads = async (person: string | null, args = '') => (await as(person, `select get_threads(${args}) as answer`)).items.map((x: { subject: string }) => x.subject);
    const bodies = (seen: { items: { body: string }[] }) => seen.items.map((r) => r.body);
    const reply = (person: string, id: number, body: string, parent?: number) => as(person, 'select add_reply($1, $2, parent => $3) as answer', [id, body, parent ?? null]).then(Number);

    // Titles that aren't out can be discussed too.
    const casting = Number(await as(ANA, `select start_thread(2, ' Casting? ', '', true) as answer`));
    const ending = Number(await as(BEN, `select start_thread(1, 'The ending', 'Well?') as answer`));
    await denied(null, `select start_thread(1, 'Guest')`);
    await assert.rejects(as(ANA, `select start_thread(1, '  a  ')`), { code: '23514' });
    await denied(ANA, `insert into threads (user_id, screen_title_id, subject) values ('${BEN}', 1, 'Not Ben')`);
    await denied(ANA, 'update threads set is_removed = true');
    assert.deepEqual(await threads(null), ['The ending', 'Casting?']);

    const first = await reply(CAT, casting, 'First');
    const second = await reply(BEN, casting, 'Second');
    const nested = await reply(ANA, casting, 'To first', first);
    await denied(null, `select add_reply(${casting}, 'Guest')`);
    await denied(CAT, `select add_reply(${casting}, 'Too deep', parent => ${nested})`);
    await denied(CAT, `select add_reply(${ending}, 'Wrong thread', parent => ${first})`);
    await assert.rejects(reply(CAT, casting, ' \n '), { code: '23514' });
    const seen = await thread(null, casting);
    assert.deepEqual([seen.total, seen.title.title, bodies(seen)], [3, 'Dune: Part Nine', ['First', 'To first', 'Second']]);
    assert.deepEqual(bodies(await as(null, `select get_thread(${casting}, 1, 1) as answer`)), ['To first']);
    // A reply moves its thread to the top.
    assert.deepEqual(await threads(null), ['Casting?', 'The ending']);
    assert.deepEqual([await threads(null, 'title_id => 1'), await threads(null, `person => '${ANA}'`)], [['The ending'], ['Casting?']]);

    // Only its writer changes something.
    for (const sql of [`select edit_reply(${first}, 'Hacked', false)`, `select delete_reply(${first})`, `select edit_thread(${casting}, 'Hacked', '', false)`,
      `select delete_thread(${casting})`, `update replies set body = 'Hacked'  where id = ${first}`, `delete from threads where id = ${casting}`]) await as(BEN, sql);
    await as(CAT, `select edit_reply(${first}, 'First!', true)`);
    const edited = await thread(CAT, casting);
    assert.deepEqual([edited.subject, edited.is_edited, edited.items[0].body, edited.items[0].is_edited, edited.items[0].is_mine], ['Casting?', false, 'First!', true, true]);

    // Blocking hides them from each other everywhere, and nobody else.
    await as(BEN, `select block_user('${ANA}')`);
    assert.deepEqual([await thread(BEN, casting), await threads(ANA), bodies(await thread(ANA, casting)), (await thread(CAT, casting)).total],
      [null, ['Casting?'], ['First!', 'To first'], 3]);
    assert.deepEqual((await as(BEN, `select count(*)::int as answer from replies`)), 0);
    await denied(BEN, `select add_reply(${casting}, 'Still here')`);
    await as(BEN, `select unblock_user('${ANA}')`);

    // Reports and removals.
    await as(CAT, `select report_user('${BEN}', 'spam', reported_thread => ${ending})`);
    await as(ANA, `select report_user('${BEN}', 'hate', reported_reply => ${second})`);
    await as(ANA, `select report_user('${BEN}', 'hate', reported_reply => ${second})`);
    await as(ANA, `select report_user('${BEN}', 'hate', reported_reply => ${first})`);
    const posts = (await queue()).items.filter((c: { kind: string }) => c.kind === 'thread' || c.kind === 'reply');
    assert.deepEqual(posts.map((c: any) => [c.kind, c.post.subject, c.post.thread_id, c.post.title.title, c.reports[0].body]),
      [['thread', 'The ending', ending, 'Dune', 'The ending\n\nWell?'], ['reply', 'Casting?', casting, 'Dune: Part Nine', 'Second']]);
    const open = (await queue()).total;
    await as(MOD, `select set_removed('reply', ${second}, true)`);
    await as(MOD, `select set_removed('thread', ${ending}, true)`);
    assert.equal((await queue()).total, open - 2);
    assert.deepEqual([bodies(await thread(null, casting)), (await thread(BEN, casting)).items[2].is_removed], [['First!', 'To first'], true]);
    assert.deepEqual([await thread(null, ending), (await thread(BEN, ending)).is_removed], [null, true]);
    await denied(BEN, `select add_reply(${ending}, 'Bump')`);
    await as(BEN, `select delete_thread(${ending})`);
    await as(MOD, `select set_removed('thread', ${ending}, false)`);
    assert.equal((await thread(null, ending)).subject, 'The ending');

    // Bans.
    await as(MOD, `select set_banned('${CAT}', true)`);
    assert.deepEqual(bodies(await thread(null, casting)), ['To first']);
    for (const sql of [`select start_thread(1, 'Banned')`, `select add_reply(${casting}, 'Banned')`]) await denied(CAT, sql);
    await as(MOD, `select set_banned('${CAT}', false)`);

    // Answers outlive what they answered, but a thread takes everything along.
    await as(CAT, `select delete_reply(${first})`);
    assert.deepEqual((await thread(null, casting)).items.map((r: any) => [r.body, r.parent_id]), [['To first', first]]);
    await as(ANA, `select delete_thread(${casting})`);
    assert.equal((await db.query('select count(*)::int as n from replies')).rows[0].n, 0);
    assert.equal((await db.query(`select body from reports where kind = 'reply'`)).rows[0].body, 'Second');
  });

  await t.test('subthreads', async () => {
    const start = (person: string, subject: string, main?: number, title = 1) => as(person, 'select start_thread($1, $2, main => $3) as answer', [title, subject, main ?? null]).then(Number);
    const list = async (person: string | null, args = '') => (await as(person, `select get_threads(${args}) as answer`)).items.map((x: { subject: string }) => x.subject);
    const thread = (person: string | null, id: number) => as(person, 'select get_thread($1) as answer', [id]);
    await db.query('delete from threads');

    const main = await start(ANA, 'Main');
    const other = await start(BEN, 'Other');
    const sub = await start(CAT, 'Sub', main);
    // It moves the main thread up, and is listed there and on its writer's profile only.
    assert.deepEqual([await list(null), await list(null, `main => ${main}`), await list(null, `person => '${CAT}'`), await list(null, 'title_id => 1')],
      [['Main', 'Other'], ['Sub'], ['Sub'], ['Main', 'Other']]);
    assert.equal((await as(null, 'select get_threads() as answer')).items[0].subthreads, 1);
    assert.deepEqual([(await thread(null, sub)).main, (await thread(null, sub)).is_subthread, (await thread(null, main)).main], [{ id: main, subject: 'Main' }, true, null]);
    await as(ANA, `select add_reply(${other}, 'Bump')`);
    assert.deepEqual(await list(null), ['Other', 'Main']);
    await as(BEN, `select add_reply(${sub}, 'Bump')`);
    assert.deepEqual(await list(null), ['Main', 'Other']);

    await assert.rejects(start(BEN, 'Too deep', sub), { code: '42501' });
    await assert.rejects(start(BEN, 'Other movie', main, 2), { code: '42501' });
    await denied(null, `select start_thread(1, 'Guest', main => ${main})`);
    await denied(CAT, `update threads set parent_id = null where id = ${sub}`);

    // Whoever can't see the main thread still finds the subthread, and can't open more.
    await as(ANA, `select block_user('${BEN}')`);
    assert.deepEqual([await list(BEN), (await thread(BEN, sub)).main], [['Sub', 'Other'], null]);
    await assert.rejects(start(BEN, 'Blocked', main), { code: '42501' });
    await as(ANA, `select unblock_user('${BEN}')`);
    await as(MOD, `select set_removed('thread', ${main}, true)`);
    assert.deepEqual(await list(null), ['Sub', 'Other']);
    await assert.rejects(start(ANA, 'Removed', main), { code: '42501' });
    await as(MOD, `select set_removed('thread', ${main}, false)`);

    await as(ANA, `select delete_thread(${main})`);
    assert.deepEqual([await list(null), (await thread(null, sub)).is_subthread, (await thread(null, sub)).total], [['Sub', 'Other'], false, 1]);
  });

  await t.test('posting limits count what was deleted, not edits, and are per person', async () => {
    await db.query('delete from private.recent_posts');
    const start = (person: string) => as(person, `select start_thread(1, 'One more') as answer`);
    const tooMany = (promise: Promise<unknown>) => assert.rejects(promise, { code: 'PT429' });
    for (let i = 0; i < 5; i++) await as(CAT, `select delete_thread(${await start(CAT)})`);
    await tooMany(start(CAT));
    await tooMany(as(CAT, `insert into threads (screen_title_id, subject) values (1, 'Straight to the table')`));
    const other = await start(ANA);

    // A new hour, but the day's limit still holds.
    await db.query(`update private.recent_posts set created_at = created_at - interval '2 hours'`);
    await db.query(`insert into private.recent_posts select '${CAT}', 'threads', now() - interval '3 hours' from generate_series(1, 14)`);
    const last = await start(CAT);
    await tooMany(start(CAT));
    for (let i = 0; i < 6; i++) await as(CAT, `select edit_thread(${last}, 'Edited ${i}', '', false)`);
    await as(CAT, `select add_reply(${other}, 'Replies have their own limit')`);
    await db.query(`update private.recent_posts set created_at = created_at - interval '1 day'`);
    await start(CAT);
    assert.equal((await db.query(`select 1 from private.recent_posts where user_id = '${CAT}'`)).rowCount, 1);

    // Changing a rating again and again is not posting.
    await as(CAT, 'select delete_review(1)');
    for (let i = 0; i < 120; i++) await as(CAT, `select save_review(1, ${(i % 5) + 1})`);
    assert.equal((await db.query(`select 1 from private.recent_posts where kind = 'reviews'`)).rowCount, 1);
    await denied(CAT, 'delete from private.recent_posts');
    await db.query(`delete from threads where subject like 'Edited%' or subject = 'One more'`);
  });

  await t.test('deleting an account takes everything with it', async () => {
    await denied(null, 'select delete_account()');
    await as(BEN, 'select delete_account()');
    const { rows } = await db.query(`select (select count(*)::int from auth.users) as users, (select count(*)::int from profiles) as profiles,
      (select count(*)::int from reports where reported_id is null and reported_username = 'ben') as reports`);
    assert.deepEqual(rows[0], { users: 3, profiles: 3, reports: 5 });
  });
});
