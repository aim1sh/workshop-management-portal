import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { checkConnection, closePool, query } from '../src/shared/db.js';
import { runUp } from '../src/db/migrate.js';
import { getNextSequence } from '../src/shared/sequence.js';
import { DEFAULT_WORKSHOP_ID } from '../src/middleware/auth.js';

describe('PitPerks Atomic Sequence Concurrency Tests', () => {
  before(async () => {
    await checkConnection();
    await runUp();
    // Clean any prior concurrency test rows
    await query("DELETE FROM document_sequences WHERE document_type = 'test_concurrency'");
  });

  after(async () => {
    await query("DELETE FROM document_sequences WHERE document_type = 'test_concurrency'");
    await closePool();
  });

  test('50 concurrent parallel requests generate strictly unique and ascending references without gaps', async () => {
    const totalRequests = 50;

    // Fire 50 simultaneous asynchronous promises
    const promises = Array.from({ length: totalRequests }, () =>
      getNextSequence({
        dealershipId: DEFAULT_WORKSHOP_ID,
        departmentCode: 'DEP-MEC',
        documentType: 'test_concurrency',
        fiscalYear: 2026,
      })
    );

    const results = await Promise.all(promises);

    // 1. Verify all 50 are non-null and correctly prefixed
    assert.equal(results.length, totalRequests);
    results.forEach((ref) => {
      assert.match(ref, /^PP-MEC-2026-\d{4}$/);
    });

    // 2. Verify all 50 are strictly unique (0 collisions)
    const uniqueSet = new Set(results);
    assert.equal(uniqueSet.size, totalRequests, `Must have ${totalRequests} unique numbers with zero collisions`);

    // 3. Verify numbers are strictly consecutive from 0001 to 0050 with 0 gaps
    const extractedNumbers = results
      .map((ref) => parseInt(ref.split('-').pop(), 10))
      .sort((a, b) => a - b);

    for (let i = 0; i < totalRequests; i++) {
      const expectedNumber = i + 1;
      assert.equal(
        extractedNumbers[i],
        expectedNumber,
        `Expected sequence position ${i} to be ${expectedNumber}, got ${extractedNumbers[i]}`
      );
    }
  });
});

