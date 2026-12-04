import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatTime, validTrack } from '../src/music.js';

test('track times read as m:ss', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(65.4), '1:05');
  assert.equal(formatTime(NaN), '0:00');
});

test('only local /music files or https URLs are accepted as tracks', () => {
  assert.ok(validTrack({ src: '/music/outer-space.mp3', title: 'Outer Space' }));
  assert.ok(validTrack({ src: 'https://cdn.example.com/a.mp3', title: 'A' }));
  assert.ok(!validTrack({ src: 'javascript:alert(1)', title: 'x' }));
  assert.ok(!validTrack({ src: '/music/../secret.mp3', title: 'x' }));
  assert.ok(!validTrack({ src: '/music/a.mp3' }));
});
