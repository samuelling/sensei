// Matching museum records to the artist and work a critique named.
import assert from 'node:assert/strict';
import { sameArtist, titleScore, norm } from '../js/ui/artrefs.js';

assert.equal(norm('Käthe Kollwitz'), 'kathe kollwitz');
assert.ok(sameArtist('Edgar Degas', 'Hilaire Germain Edgar Degas'));
assert.ok(sameArtist('Hans Holbein the Younger', 'Hans Holbein, the younger'));
assert.ok(sameArtist('Rembrandt van Rijn', 'Rembrandt van Rijn'));
assert.ok(!sameArtist('Rembrandt van Rijn', 'Rembrandt Peale'));
assert.ok(sameArtist('Leonardo da Vinci', 'Leonardo da Vinci'));
assert.ok(sameArtist('Albrecht Dürer', 'Albrecht Durer'));
assert.ok(sameArtist('J.M.W. Turner', 'Joseph Mallord William Turner'));
assert.ok(!sameArtist('Kim Jung Gi', 'Kim Eung-won'));
assert.ok(!sameArtist('John Singer Sargent', 'Walter Shirlaw'));
assert.ok(sameArtist('Sargent', 'John Singer Sargent'));
assert.equal(titleScore('The Cardinal', 'The Cardinal'), 1);
assert.ok(titleScore('Study of a Woman Seated', 'Seated Woman, study') >= 0.5);
assert.ok(titleScore('Self-Portrait with Saskia', 'Adam and Eve') < 0.5);
console.log('artrefs tests passed');
