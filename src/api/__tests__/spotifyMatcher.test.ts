import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Song } from '../saavn.ts';
import type { SpotifyTrack } from '../spotify.ts';
import { matchSpotifyPlaylist, matchSpotifyTrack } from '../spotifyMatcher.ts';

function makeSong(overrides: Partial<Song> = {}): Song {
  return {
    id: 'song-1',
    title: 'Kaali Hoodie',
    artist: 'Sidhu Moose Wala, Bohemia',
    album: 'No Name',
    duration: 187,
    artwork: 'https://example.test/art.jpg',
    streamUrl: 'https://example.test/stream.mp3',
    ...overrides,
  };
}

function makeTrack(overrides: Partial<SpotifyTrack> = {}): SpotifyTrack {
  return {
    title: 'Kaali Hoodie',
    artist: 'Sidhu Moose Wala, Bohemia, The Kidd',
    artists: ['Sidhu Moose Wala', 'Bohemia', 'The Kidd'],
    durationSec: 187,
    ...overrides,
  };
}

describe('matchSpotifyTrack', () => {
  it('marks exact title and artist match (ignoring feat. tags) as matched', async () => {
    const track = makeTrack({
      title: 'Brown Munde (feat. Gurinder Gill)',
      artist: 'AP Dhillon, Gminxr',
      artists: ['AP Dhillon', 'Gminxr'],
      durationSec: 267,
    });
    const candidate = makeSong({
      id: 'bm-1',
      title: 'Brown Munde',
      artist: 'AP Dhillon, Gurinder Gill, Gminxr',
      duration: 267,
    });
    const res = await matchSpotifyTrack(track, async () => [candidate]);
    assert.equal(res.status, 'matched');
    assert.equal(res.song?.id, 'bm-1');
  });

  it('sends matching title with different artist to needs_review instead of auto-matching', async () => {
    const track = makeTrack({
      title: 'Lover',
      artist: 'Diljit Dosanjh',
      artists: ['Diljit Dosanjh'],
      durationSec: 190,
    });
    const wrongArtist = makeSong({
      id: 'taylor-1',
      title: 'Lover',
      artist: 'Taylor Swift',
      duration: 221,
    });
    const res = await matchSpotifyTrack(track, async () => [wrongArtist]);
    assert.equal(res.status, 'needs_review');
    assert.equal(res.song, undefined);
    assert.equal(res.candidates.length, 1);
    assert.equal(res.candidates[0].id, 'taylor-1');
  });

  it('sends remix/lofi variants of an original track to needs_review', async () => {
    const track = makeTrack({
      title: 'Lover',
      artist: 'Diljit Dosanjh',
      artists: ['Diljit Dosanjh'],
      durationSec: 190,
    });
    const remix = makeSong({
      id: 'remix-1',
      title: 'Lover (Slowed + Reverb)',
      artist: 'Diljit Dosanjh',
      duration: 215,
    });
    const res = await matchSpotifyTrack(track, async () => [remix]);
    assert.equal(res.status, 'needs_review');
    assert.equal(res.song, undefined);
    assert.equal(res.candidates[0].id, 'remix-1');
  });

  it('marks track as not_found when search returns no results or unrelated tracks', async () => {
    const track = makeTrack({ title: 'Obscure Track 999', artist: 'Unknown Artist', artists: ['Unknown Artist'] });
    const empty = await matchSpotifyTrack(track, async () => []);
    assert.equal(empty.status, 'not_found');
    assert.equal(empty.candidates.length, 0);

    const unrelated = await matchSpotifyTrack(track, async () => [
      makeSong({ id: 'u1', title: 'Completely Different Song', artist: 'Other Singer' }),
    ]);
    assert.equal(unrelated.status, 'not_found');
  });

  it('prevents short titles from substring-matching longer numeric or word titles', async () => {
    const track = makeTrack({
      title: '295',
      artist: 'Sidhu Moose Wala',
      artists: ['Sidhu Moose Wala'],
      durationSec: 270,
    });
    const badCandidate = makeSong({
      id: 'bad-2959',
      title: '2959 Remix Special',
      artist: 'Sidhu Moose Wala',
      duration: 270,
    });
    const res = await matchSpotifyTrack(track, async () => [badCandidate]);
    assert.equal(res.status, 'not_found');
    assert.equal(res.candidates.length, 0);
  });

  it('sends >30s duration mismatch with matching title and artist to needs_review', async () => {
    const track = makeTrack({
      title: 'G.O.A.T.',
      artist: 'Diljit Dosanjh',
      artists: ['Diljit Dosanjh'],
      durationSec: 180,
    });
    const mismatch = makeSong({
      id: 'dur-bad',
      title: 'G.O.A.T.',
      artist: 'Diljit Dosanjh',
      duration: 240,
    });
    const res = await matchSpotifyTrack(track, async () => [mismatch]);
    assert.equal(res.status, 'needs_review');
    assert.equal(res.song, undefined);
    assert.equal(res.candidates[0].id, 'dur-bad');
  });

  it('enforces bidirectional version marker agreement (acoustic/live vs original or different version)', async () => {
    const acousticTrack = makeTrack({
      title: 'Lover (Acoustic)',
      artist: 'Diljit Dosanjh',
      artists: ['Diljit Dosanjh'],
      durationSec: 190,
    });
    const original = makeSong({
      id: 'orig-1',
      title: 'Lover',
      artist: 'Diljit Dosanjh',
      duration: 190,
    });
    const live = makeSong({
      id: 'live-1',
      title: 'Lover (Live)',
      artist: 'Diljit Dosanjh',
      duration: 190,
    });

    const resOrig = await matchSpotifyTrack(acousticTrack, async () => [original]);
    assert.equal(resOrig.status, 'needs_review');
    assert.equal(resOrig.song, undefined);

    const resLive = await matchSpotifyTrack(acousticTrack, async () => [live]);
    assert.equal(resLive.status, 'needs_review');
    assert.equal(resLive.song, undefined);
  });

  it('prefers candidate whose album matches track.album when title, artist, and duration tie', async () => {
    const track = makeTrack({
      title: '295',
      artist: 'Sidhu Moose Wala',
      artists: ['Sidhu Moose Wala'],
      album: 'Moosetape',
      durationSec: 270,
    });
    const compilation = makeSong({
      id: 'comp-1',
      title: '295',
      artist: 'Sidhu Moose Wala',
      album: 'Best of Sidhu Hits',
      duration: 270,
    });
    const albumHit = makeSong({
      id: 'moose-1',
      title: '295',
      artist: 'Sidhu Moose Wala',
      album: 'Moosetape',
      duration: 270,
    });
    const res = await matchSpotifyTrack(track, async () => [compilation, albumHit]);
    assert.equal(res.status, 'matched');
    assert.equal(res.song?.id, 'moose-1');
  });

  it('preserves Gurmukhi Unicode letters and vowel marks when matching', async () => {
    const track = makeTrack({
      title: 'ਕਾਲੀ Hoodie',
      artist: 'ਮੂਸੇ ਵਾਲਾ',
      artists: ['ਮੂਸੇ ਵਾਲਾ'],
      durationSec: 187,
    });
    const candidate = makeSong({
      id: 'gurmukhi-1',
      title: 'ਕਾਲੀ Hoodie',
      artist: 'ਮੂਸੇ ਵਾਲਾ',
      duration: 187,
    });
    const wrongCandidate = makeSong({
      id: 'gurmukhi-wrong',
      title: 'ਸੋਹਣਾ Hoodie',
      artist: 'ਮੂਸੇ ਵਾਲਾ',
      duration: 187,
    });
    const res = await matchSpotifyTrack(track, async () => [wrongCandidate, candidate]);
    assert.equal(res.status, 'matched');
    assert.equal(res.song?.id, 'gurmukhi-1');
  });

  it('retries with title-only query when title+artist returns unrelated songs', async () => {
    const track = makeTrack({
      title: 'Kutt Maar',
      artist: 'Zafar',
      artists: ['Zafar'],
      durationSec: 185,
    });
    const res = await matchSpotifyTrack(track, async (q) => {
      if (q === 'Kutt Maar Zafar') {
        return [
          makeSong({ id: 'wrong-1', title: 'Happy Birthday Zafar', artist: 'Erman', duration: 180 }),
          makeSong({ id: 'wrong-2', title: 'Zafarnama', artist: 'Bhai Mehal Singh', duration: 300 }),
        ];
      }
      if (q === 'Kutt Maar') {
        return [makeSong({ id: 'kutt-1', title: 'Kutt Maar', artist: 'Zafar', duration: 185 })];
      }
      return [];
    });
    assert.equal(res.status, 'matched');
    assert.equal(res.song?.id, 'kutt-1');
  });

  it('auto-matches Title Track, Original/Orignal Version, repeated-letter artist, and romanized Punjabi variants', async () => {
    const yankee = await matchSpotifyTrack(
      makeTrack({ title: 'Yankee - Title Track', artist: 'Jass Bajwa, Gagana, Jassi X', artists: ['Jass Bajwa', 'Gagana', 'Jassi X'], durationSec: 180 }),
      async () => [makeSong({ id: 'y-1', title: 'Yankee', artist: 'Jass Bajwa, Gagana', duration: 180 })],
    );
    assert.equal(yankee.status, 'matched');
    assert.equal(yankee.song?.id, 'y-1');

    const mahaul = await matchSpotifyTrack(
      makeTrack({ title: 'Mahaul', artist: 'Gurmeet Dhindsa', artists: ['Gurmeet Dhindsa'], durationSec: 200 }),
      async () => [makeSong({ id: 'm-1', title: 'Mahaul (Original)', artist: 'Gurmeet Dhindsa', duration: 200 })],
    );
    assert.equal(mahaul.status, 'matched');
    assert.equal(mahaul.song?.id, 'm-1');

    const badnam = await matchSpotifyTrack(
      makeTrack({ title: 'Badnam ( Orignal Version )', artist: 'Mankirt Aulakh, DJ Flow', artists: ['Mankirt Aulakh', 'DJ Flow'], durationSec: 210 }),
      async () => [makeSong({ id: 'b-1', title: 'Badnam (Original Version)', artist: 'Mankirt Aulakh', duration: 210 })],
    );
    assert.equal(badnam.status, 'matched');
    assert.equal(badnam.song?.id, 'b-1');

    const sippy = await matchSpotifyTrack(
      makeTrack({ title: "Don't Bark If You Can't Bite", artist: 'Siippyy Gill', artists: ['Siippyy Gill'], durationSec: 195 }),
      async () => [makeSong({ id: 's-1', title: "Don't Bark If You Can't Bite", artist: 'Sippy Gill', duration: 195 })],
    );
    assert.equal(sippy.status, 'matched');
    assert.equal(sippy.song?.id, 's-1');

    const jad = await matchSpotifyTrack(
      makeTrack({ title: 'Jad v Julm Sikhan te hoye', artist: 'Kam Lohgarh, Pritpal Singh Bargari', artists: ['Kam Lohgarh', 'Pritpal Singh Bargari'], durationSec: 220 }),
      async () => [makeSong({ id: 'j-1', title: 'Jadd V Julam Sikhan Te Hoye', artist: 'Pritpal Singh Bargari, Tren D', duration: 220 })],
    );
    assert.equal(jad.status, 'matched');
    assert.equal(jad.song?.id, 'j-1');
  });

  it('auto-matches space-collapsed artist/title (GKhan/G Khan, Bad Time/Badtime) and 1-edit artist (Mutiar/Mattiar)', async () => {
    const gkhan = await matchSpotifyTrack(
      makeTrack({ title: 'Daaru', artist: 'GKhan, Jasmeen Akhtar', artists: ['GKhan', 'Jasmeen Akhtar'], durationSec: 185 }),
      async () => [makeSong({ id: 'gk-1', title: 'Daaru (feat. Jasmeen Akhtar)', artist: 'G Khan', duration: 185 })],
    );
    assert.equal(gkhan.status, 'matched');
    assert.equal(gkhan.song?.id, 'gk-1');

    const mutiar = await matchSpotifyTrack(
      makeTrack({ title: 'Tere Bina Lagda Na Jee', artist: 'Gurpal Mutiar', artists: ['Gurpal Mutiar'], durationSec: 205 }),
      async () => [makeSong({ id: 'gm-1', title: 'Tere Bina Lagda Na Jee', artist: 'Gurpal Mattiar', duration: 205 })],
    );
    assert.equal(mutiar.status, 'matched');
    assert.equal(mutiar.song?.id, 'gm-1');

    const badtime = await matchSpotifyTrack(
      makeTrack({ title: 'Bad Time', artist: 'Lucky Rai, Avvy Sra', artists: ['Lucky Rai', 'Avvy Sra'], durationSec: 170 }),
      async () => [makeSong({ id: 'bt-1', title: 'Badtime', artist: 'Lucky Rai', duration: 170 })],
    );
    assert.equal(badtime.status, 'matched');
    assert.equal(badtime.song?.id, 'bt-1');
  });

  it('auto-matches YouTube pipe/visualizer titles when artist matches and picks exact auto-match over sequel/version', async () => {
    const golden = await matchSpotifyTrack(
      makeTrack({ title: 'Golden Lane', artist: 'Koshik, Kanwar Ji', artists: ['Koshik', 'Kanwar Ji'], durationSec: 175 }),
      async () => [
        makeSong({
          id: 'yt:gold',
          title: 'Golden Lane (Visual Video) - Koshik @kanwar_Ji5 Parry Sood | Latest Song 2025',
          artist: 'Koshik',
          duration: 175,
        }),
      ],
    );
    assert.equal(golden.status, 'matched');
    assert.equal(golden.song?.id, 'yt:gold');

    const muse = await matchSpotifyTrack(
      makeTrack({ title: 'Muse On', artist: 'TEJAY, Spy Boi', artists: ['TEJAY', 'Spy Boi'], durationSec: 180 }),
      async () => [
        makeSong({
          id: 'yt:muse',
          title: 'MUSE ON (official video) TEJAY | SpyBoi |Latest punjabi songs 2024 | New punjabi song 2024',
          artist: 'TEJAY',
          duration: 180,
        }),
      ],
    );
    assert.equal(muse.status, 'matched');
    assert.equal(muse.song?.id, 'yt:muse');

    const expert = await matchSpotifyTrack(
      makeTrack({ title: 'Expert Jatt', artist: 'Nawab', artists: ['Nawab'], durationSec: 190 }),
      async () => [
        makeSong({ id: 'ej-2', title: 'Expert Jatt 2', artist: 'Nawab, Freshy Lubana', album: 'Expert Jatt 2', duration: 190 }),
        makeSong({ id: 'ej-1', title: 'Expert Jatt', artist: 'Nawab', duration: 190 }),
      ],
    );
    assert.equal(expert.status, 'matched');
    assert.equal(expert.song?.id, 'ej-1');
  });

  it('auto-matches YouTube label uploads with artist in title and u/you shorthand', async () => {
    const smallTown = await matchSpotifyTrack(
      makeTrack({ title: 'Small Town Boys', artist: 'Sharan Deol, Shera Sandhu', artists: ['Sharan Deol', 'Shera Sandhu'], durationSec: 190 }),
      async () => [
        makeSong({
          id: 'yt:stb',
          title: 'Small Town Boys || Sharan Deol Feat Shera Sandhu || Official Video || New Punjabi Song 2023',
          artist: 'Rise Media Records',
          duration: 190,
        }),
      ],
    );
    assert.equal(smallTown.status, 'matched');
    assert.equal(smallTown.song?.id, 'yt:stb');

    const quitCurvy = await matchSpotifyTrack(
      makeTrack({ title: 'Quit (Curvy)', artist: 'Prm Nagra, Arjay Beats', artists: ['Prm Nagra', 'Arjay Beats'], durationSec: 175 }),
      async () => [
        makeSong({
          id: 'yt:quit',
          title: 'QUIT (CURVY) OFFICIAL VIDEO - Prm Nagra | Junction 21 records | New Punjabi Songs 2024',
          artist: 'Junction 21 Records',
          duration: 175,
        }),
      ],
    );
    assert.equal(quitCurvy.status, 'matched');
    assert.equal(quitCurvy.song?.id, 'yt:quit');

    const beforeU = await matchSpotifyTrack(
      makeTrack({ title: 'Before u', artist: 'Simar Dorraha', artists: ['Simar Dorraha'], durationSec: 185 }),
      async () => [makeSong({ id: 'bu-1', title: 'Before You', artist: 'Simar Dorraha', duration: 185 })],
    );
    assert.equal(beforeU.status, 'matched');
    assert.equal(beforeU.song?.id, 'bu-1');
  });

  it('keeps completely different artists in needs_review even when cleaned title matches within 2s duration', async () => {
    const track = makeTrack({
      title: 'Small Circle (feat. Manni Sandhu)',
      artist: 'Ekam Sudhar, Manni Sandhu',
      artists: ['Ekam Sudhar', 'Manni Sandhu'],
      durationSec: 180,
    });
    const channelUpload = makeSong({
      id: 'yt:sc-1',
      title: 'Small Circle',
      artist: 'Punjabi Records Channel',
      duration: 182,
    });
    const res = await matchSpotifyTrack(track, async () => [channelUpload]);
    assert.equal(res.status, 'needs_review');
    assert.equal(res.candidates[0]?.id, 'yt:sc-1');

    // Different artist with > 2s diff, missing duration, or remix/slowed/reverb/lofi/live/cover/sped-up also stays in needs_review
    const tooFar = await matchSpotifyTrack(track, async () => [
      makeSong({ id: 'yt:sc-far', title: 'Small Circle', artist: 'Other Singer', duration: 185 }),
    ]);
    assert.equal(tooFar.status, 'needs_review');

    const missingDur = await matchSpotifyTrack(
      makeTrack({ title: 'Small Circle', artist: 'Ekam Sudhar', artists: ['Ekam Sudhar'], durationSec: 0 }),
      async () => [channelUpload],
    );
    assert.equal(missingDur.status, 'needs_review');

    for (const variant of [
      'Small Circle (Remix)',
      'Small Circle (Slowed + Reverb)',
      'Small Circle (Lo-Fi)',
      'Small Circle (Live)',
      'Small Circle (Cover)',
      'Small Circle (Sped Up)',
    ]) {
      const varRes = await matchSpotifyTrack(track, async () => [
        makeSong({ id: `v-${variant}`, title: variant, artist: 'Other Singer', duration: 180 }),
      ]);
      assert.equal(varRes.status, 'needs_review', `Expected needs_review for ${variant}`);
    }
  });

  it('matches YouTube promo pipe titles, 1-edit artist prefix titles, and parenthetical subtitles', async () => {
    // 1. Leading promo segment before "|" should not wipe the song title
    const pipeTrack = makeTrack({
      title: 'KI CHALDA',
      artist: 'Deep Bajwa',
      artists: ['Deep Bajwa'],
      durationSec: 163,
    });
    const pipeCand = makeSong({
      id: 'yt:pipe-1',
      title: 'New Punjabi Songs 2023 | Ki Chalda - Deep Bajwa | Latest Punjabi song 2023 | Ghost Productions',
      artist: 'Ghost Productions',
      duration: 163,
    });
    const pipeRes = await matchSpotifyTrack(pipeTrack, async () => [pipeCand]);
    assert.equal(pipeRes.status, 'matched');
    assert.equal(pipeRes.song?.id, 'yt:pipe-1');

    // 2. "<Artist> - <Title>" with 1-edit artist spelling
    const editTrack = makeTrack({
      title: 'Pehla Pehla Pyaar',
      artist: 'Simar Dorraha',
      artists: ['Simar Dorraha'],
      durationSec: 318,
    });
    const editCand = makeSong({
      id: 'yt:edit-1',
      title: 'Simar Doraha - Pehla Pehla Pyaar Swankdesi',
      artist: 'Swankdesi Records',
      duration: 318,
    });
    const editRes = await matchSpotifyTrack(editTrack, async () => [editCand]);
    assert.equal(editRes.status, 'matched');
    assert.equal(editRes.song?.id, 'yt:edit-1');

    // 3. Parenthetical subtitle with exact artist match
    const parenTrack = makeTrack({
      title: 'Hold Your Horses (Ghodiyan)',
      artist: 'The Landers, Ary B',
      artists: ['The Landers', 'Ary B'],
      durationSec: 138,
    });
    const parenCand = makeSong({
      id: 'yt:paren-1',
      title: 'Hold Your Horses',
      artist: 'Landers, Ary B',
      duration: 138,
    });
    const parenRes = await matchSpotifyTrack(parenTrack, async () => [parenCand]);
    assert.equal(parenRes.status, 'matched');
    assert.equal(parenRes.song?.id, 'yt:paren-1');

    // 4. Multi-artist query fallback catches label uploads indexed by all credited artists
    const queriesSeen: string[] = [];
    const multiTrack = makeTrack({
      title: 'Damm te',
      artist: 'Kauri Jhamat, Rixc',
      artists: ['Kauri Jhamat', 'Rixc'],
      durationSec: 163,
    });
    const multiCand = makeSong({
      id: 'yt:multi-1',
      title: 'Damm te (official Audio) Kauri Jhamat || Rixc || Latest Panjabi Songs 2024',
      artist: 'Riyasat Records',
      duration: 164,
    });
    const multiRes = await matchSpotifyTrack(multiTrack, async (q) => {
      queriesSeen.push(q);
      return q === 'Damm te Kauri Jhamat Rixc' ? [multiCand] : [];
    });
    assert.equal(multiRes.status, 'matched');
    assert.equal(multiRes.song?.id, 'yt:multi-1');
    assert.deepEqual(queriesSeen, ['Damm te Kauri Jhamat', 'Damm te Kauri Jhamat Rixc']);
  });

  it('sends Spotify tracks with version labels (dhol, remix, slowed, live, acoustic) to needs_review when candidate lacks the label', async () => {
    for (const [spTitle, candTitle, spArtist] of [
      ['Kabran (Dhol Version)', 'Kabran', 'Mand'],
      ['Sochta Houn (Remix)', 'Sochta Houn', 'Nusrat Fateh Ali Khan'],
      ['Raja Rani (Slowed)', 'Raja Rani', 'Sidhu Moose Wala'],
      ['Born Free (Live)', 'Born Free', 'Ranjit Bawa'],
      ['Lover (Acoustic)', 'Lover', 'Diljit Dosanjh'],
    ]) {
      const res = await matchSpotifyTrack(
        makeTrack({ title: spTitle, artist: spArtist, artists: [spArtist], durationSec: 170 }),
        async () => [makeSong({ id: `cand-${candTitle}`, title: candTitle, artist: spArtist, duration: 170 })],
      );
      assert.equal(res.status, 'needs_review', `Expected needs_review for "${spTitle}" vs "${candTitle}"`);
      assert.equal(res.candidates[0]?.title, candTitle);
    }

    // Matching dhol version label on both sides still matches normally
    const dholBoth = await matchSpotifyTrack(
      makeTrack({ title: 'Kabran (Dhol Version)', artist: 'Mand', artists: ['Mand'], durationSec: 162 }),
      async () => [makeSong({ id: 'yt:dhol-ok', title: 'Kabran (Dhol Mix)', artist: 'Mand', duration: 162 })],
    );
    assert.equal(dholBoth.status, 'matched');
    assert.equal(dholBoth.song?.id, 'yt:dhol-ok');
  });

  it('matches full-name artist credits across honorific/group affixes without auto-matching single surnames', async () => {
    const track = makeTrack({
      title: 'Singhan Naal Vair',
      artist: 'Kam Lohgarh, Mehal Singh Chandigarh Jatha',
      artists: ['Kam Lohgarh', 'Mehal Singh Chandigarh Jatha'],
      durationSec: 178,
    });
    const exactSinger = makeSong({
      id: 'yt:mehal-1',
      title: 'Singhan Naal Vair',
      artist: 'Bhai Mehal Singh Ji',
      duration: 178,
    });
    const res = await matchSpotifyTrack(track, async () => [exactSinger]);
    assert.equal(res.status, 'matched');
    assert.equal(res.song?.id, 'yt:mehal-1');

    // Guard: sharing only a single surname token (e.g. "Gill") must NOT auto-match
    const surnameOnly = await matchSpotifyTrack(
      makeTrack({ title: 'Toyya Patt', artist: 'V21 Gill', artists: ['V21 Gill'], durationSec: 137 }),
      async () => [makeSong({ id: 'yt:viraj', title: 'Toyya Patt', artist: 'Viraj Gill', duration: 137 })],
    );
    assert.equal(surnameOnly.status, 'needs_review');
  });
});

describe('matchSpotifyPlaylist', () => {
  it('groups tracks into matched, needsReview, and notFound and reports progress', async () => {
    const tracks: SpotifyTrack[] = [
      makeTrack({ title: 'Kaali Hoodie', artist: 'Sidhu Moose Wala', artists: ['Sidhu Moose Wala'] }),
      makeTrack({ title: 'Lover', artist: 'Diljit Dosanjh', artists: ['Diljit Dosanjh'] }),
      makeTrack({ title: 'Missing Song', artist: 'Nobody', artists: ['Nobody'] }),
    ];

    const calls: Array<[number, number]> = [];
    const summary = await matchSpotifyPlaylist(
      tracks,
      async (q) => {
        if (q.includes('Kaali Hoodie')) return [makeSong({ id: 'm1', title: 'Kaali Hoodie', artist: 'Sidhu Moose Wala' })];
        if (q.includes('Lover')) return [makeSong({ id: 'r1', title: 'Lover', artist: 'Taylor Swift', duration: 221 })];
        return [];
      },
      (done, total) => calls.push([done, total]),
    );

    assert.equal(summary.matched.length, 1);
    assert.equal(summary.needsReview.length, 1);
    assert.equal(summary.notFound.length, 1);
    assert.equal(calls.length, 3);
    assert.deepEqual(calls[calls.length - 1], [3, 3]);
  });

  it('reproduces saved Born Free edge-case results (newly matched + guarded needs_review)', async () => {
    const sample = JSON.parse(
      fs.readFileSync(new URL('./fixtures/born-free-sample.json', import.meta.url), 'utf8'),
    ) as Array<{
      index: number;
      spotify: SpotifyTrack;
      expectedStatus: 'matched' | 'needs_review' | 'not_found';
      expectedSongId: string | null;
      candidates: Song[];
    }>;

    assert.equal(sample.length, 12);
    for (const item of sample) {
      const res = await matchSpotifyTrack(item.spotify, async () => item.candidates);
      assert.equal(
        res.status,
        item.expectedStatus,
        `Track #${item.index} (${item.spotify.title}) status mismatch`,
      );
      if (item.expectedSongId) {
        assert.equal(
          res.song?.id,
          item.expectedSongId,
          `Track #${item.index} (${item.spotify.title}) picked song mismatch`,
        );
      }
    }
  });
});
