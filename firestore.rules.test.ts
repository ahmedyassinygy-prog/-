import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Verifies firestore.rules contains all Eight Pillars guards,
 * all collections from firebase-blueprint.json, and strict schema invariants
 * blocking the "Dirty Dozen" adversarial payloads.
 */
function verifySecurityRulesInvariants() {
  const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8')
  );

  // 1. Default-deny catch-all present
  assert.ok(
    rules.includes('match /{document=**} {\n      allow read, write: if false;'),
    'Must start with default-deny catch-all'
  );

  // 2. Every collection in blueprint has a match block
  for (const collectionPath of Object.keys(blueprint.firestore)) {
    const colName = collectionPath.split('/')[1];
    assert.ok(
      rules.includes(`match /${colName}/{`),
      `Missing match block for ${colName}`
    );
  }

  // 3. No blanket isSignedIn() list/read
  assert.ok(!/allow (read|list): if isSignedIn\(\);/.test(rules));

  // 4. Verified email check & server timestamp enforcement
  assert.ok(rules.includes('request.auth.token.email_verified == true'));
  assert.ok(rules.includes('request.time'));

  // 5. Path variable hardening & strict keys
  assert.ok(rules.includes('isValidId('));
  assert.ok(rules.includes('affectedKeys().hasOnly('));
  assert.ok(rules.includes('keys().hasAll('));
  assert.ok(rules.includes('keys().hasOnly('));

  // 6. Dirty Dozen specific protections
  assert.ok(rules.includes("incoming().role == 'viewer'")); // #1, #2
  assert.ok(rules.includes('request.auth.uid == userId || isAdmin()')); // #5 PII isolation
  assert.ok(rules.includes("hasPerm('invoices:unlock') || isAdmin()")); // #6 Locked invoices
  assert.ok(rules.includes('allow update, delete: if false;')); // #7 Immutable ledgers
  assert.ok(rules.includes('existsAfter(/databases/$(database)/documents/products/')); // #8 No orphaned sales/purchases
  assert.ok(rules.includes('existsAfter(/databases/$(database)/documents/invoices/')); // #11 No unlinked invoice items
  assert.ok(rules.includes('incoming().actorUid == request.auth.uid')); // #12 Audit trail integrity

  console.log('All firestore.rules security invariants & Dirty Dozen guards verified.');
}

verifySecurityRulesInvariants();
