// The legal pages say what they must, in every language.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');

for (const lang of ['es', 'en']) {
  const { terms, privacy } = JSON.parse(read(`languages/${lang}.json`));

  test(`the terms say that openMUN is not openmun.org nor anybody else with its name (${lang})`, () => {
    assert.match(terms.independenceDesc, /openmun\.org/);
    assert.match(terms.independenceDesc, /openmun\.app/);
  });

  test(`the privacy policy says how long the daily backups keep what was deleted (${lang})`, () => {
    const [, days] = read('../backend/luax/deploy/openmun-backup.sh').match(/KEEP_DAYS:-(\d+)/);
    assert.match(privacy.secRetBackups, new RegExp(`\\b${days}\\b`));
  });

  // It was «November» plus the current year: every January the texts claimed to be a year newer.
  test(`the date of the last change is written, not worked out from today (${lang})`, () => {
    for (const text of [terms.lastUpdatedOn, privacy.lastUpdatedOn]) assert.match(text, /\b20\d\d\b/);
    for (const page of ['TermsConditionsPage', 'PrivacyPolicyPage']) assert.doesNotMatch(read(`components/pages/${page}.jsx`), /new Date\(/);
  });

  test(`no example sends anybody to openmun.org (${lang})`, () => {
    assert.doesNotMatch(JSON.stringify({ ...JSON.parse(read(`languages/${lang}.json`)), terms: null }), /openmun\.org/i);
  });
}
