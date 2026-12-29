// Every tour package card has a photo, and the photo box keeps its shape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PARTNER_PACKAGES } from '../lib/partnerPackages.ts';
import { leadPhotoFor } from '../lib/data.ts';

const src = readFileSync('components/home/PartnerPackages.tsx', 'utf8');
const PHOTO_CITY = Function(`return ${src.match(/const PHOTO_CITY[^=]*=\s*(\{[\s\S]*?\});/)[1]}`)();

test('every TourRadar package has a photo on file', () => {
  for (const p of PARTNER_PACKAGES.filter((x) => x.partner === 'TourRadar')) {
    const cities = PHOTO_CITY[p.id] ?? p.route;
    const photo = leadPhotoFor(cities[0], [...cities, ...p.route]);
    assert.match(photo ?? '', /^https:\/\/thumb\.wikimedia\.org\//, p.id);
  }
});

test('package photos fill a fixed 4:3 box, so a tall photo cannot stretch the card', () => {
  const css = readFileSync('components/home/PartnerPackages.module.css', 'utf8');
  assert.match(css, /\.photo img \{[^}]*position: absolute;[^}]*inset: 0;/);
  assert.match(css, /\.photo \{[^}]*aspect-ratio: 4 \/ 3;/);
});
