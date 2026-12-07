import test from 'node:test';
import assert from 'node:assert/strict';
import { amendMessage, saveMessages } from '../src/messages.mjs';

function fakeDb() {
  const rows = [];
  return { rows, db: { collection: () => ({
    async insertMany(values) {
      const failures = [];
      values.forEach((value, index) => {
        if (rows.some(row => row.providerMessageId === value.providerMessageId)) failures.push({ index, code: 11000 });
        else rows.push(value);
      });
      if (failures.length) throw Object.assign(new Error('dup'), { code: 11000, writeErrors: failures });
    },
    async updateOne(filter, update) {
      const row = rows.find(item => item.providerMessageId === filter.providerMessageId);
      if (row) Object.assign(row, update.$set);
      return { matchedCount: row ? 1 : 0 };
    },
  }) } };
}
const message = (providerMessageId, text) => ({ id: `id-${providerMessageId}`, conversationId: 'c1', direction: 'outbound', messageType: 'text',
  providerMessageId, textBody: text, presentation: { sender: 'human', sender_name: 'App WhatsApp Business' } });

test('bulk history save skips duplicates and reports only the new provider ids', async () => {
  const { db, rows } = fakeDb();
  assert.deepEqual((await saveMessages(db, { messages: [message('a', '1'), message('b', '2')] })).insertedProviderIds, ['a', 'b']);
  assert.deepEqual((await saveMessages(db, { messages: [message('b', '2'), message('c', '3')] })).insertedProviderIds, ['c']);
  assert.equal(rows.length, 3);
});

test('bulk save rejects empty, oversized or id-less batches', async () => {
  const { db } = fakeDb();
  await assert.rejects(saveMessages(db, { messages: [] }), /Invalid message batch/);
  await assert.rejects(saveMessages(db, { messages: Array.from({ length: 501 }, (_, i) => message(`m${i}`, 'x')) }), /Invalid message batch/);
  await assert.rejects(saveMessages(db, { messages: [{ ...message('x', 'y'), providerMessageId: undefined }] }), /Provider message ID/);
});

test('an edit or deletion made on the phone updates the stored text and is idempotent', async () => {
  const { db, rows } = fakeDb();
  await saveMessages(db, { messages: [message('a', 'original')] });
  assert.deepEqual(await amendMessage(db, { providerMessageId: 'a', textBody: 'corregido' }), { amended: true });
  assert.deepEqual(await amendMessage(db, { providerMessageId: 'a', textBody: 'corregido' }), { amended: true });
  assert.equal(rows[0].textBody, 'corregido');
  assert.deepEqual(await amendMessage(db, { providerMessageId: 'missing', textBody: 'x' }), { amended: false });
  await assert.rejects(amendMessage(db, { providerMessageId: '', textBody: 'x' }), /Invalid amendment/);
});
