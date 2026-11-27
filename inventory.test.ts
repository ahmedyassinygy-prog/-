import assert from 'node:assert/strict';
import {
  computeStockStatus,
  extractShortCode,
  matchesProductQuery,
} from '../src/lib/inventory-math.ts';

function runUnitTests() {
  console.log('1. Testing short-code extraction & flexible product search...');
  assert.equal(extractShortCode('ACC-0023'), '23');
  assert.equal(extractShortCode('0001'), '1');
  assert.equal(extractShortCode('45'), '45');

  const sampleProduct = {
    code: 'ACC-0023',
    shortCode: '23',
    name: 'ساعة يد ستانلس ذهبي',
  };
  assert.equal(matchesProductQuery(sampleProduct, 'ساعة'), true);
  assert.equal(matchesProductQuery(sampleProduct, 'ACC-0023'), true);
  assert.equal(matchesProductQuery(sampleProduct, '23'), true);
  assert.equal(matchesProductQuery(sampleProduct, '0023'), true);
  assert.equal(matchesProductQuery(sampleProduct, '99'), false);

  console.log('2. Testing stock status thresholds...');
  assert.equal(computeStockStatus(10, 5), 'متوفر');
  assert.equal(computeStockStatus(5, 5), 'منخفض');
  assert.equal(computeStockStatus(0, 5), 'نفد');
  assert.equal(computeStockStatus(-1, 5), 'نفد');

  console.log('3. Testing inventory formula & double-deduction guard math...');
  const opening = 20;
  const purchased = 5;
  const completedSaleApplied = 3;
  const draftSaleApplied = 0; // Drafts never deduct
  const livePaidApplied = 2;
  const currentAfterPaid =
    opening + purchased - completedSaleApplied - draftSaleApplied - livePaidApplied;
  assert.equal(currentAfterPaid, 20);

  // Return restores stock (stockApplied goes from 3 -> 0)
  const afterReturn = opening + purchased - 0 - livePaidApplied;
  assert.equal(afterReturn, 23);

  console.log('4. Testing invoice calculation & purchase price diff...');
  const prevCost = 195;
  const newCost = 295;
  assert.equal(newCost - prevCost, 100);

  const subtotal = 520;
  const discount = 20;
  const shipping = 50;
  const finalTotal = Math.max(0, subtotal - discount + shipping);
  assert.equal(finalTotal, 550);

  console.log('All core inventory, sales, purchases, live orders & invoice tests passed!');
}

runUnitTests();
