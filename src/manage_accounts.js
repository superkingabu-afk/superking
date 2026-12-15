const fs = require('fs');
const path = require('path');

const action = process.env.ACTION || '';
let rawUsersInput = process.env.USERS_INPUT || '';
let rawList = (process.env.LIST || '').trim().toLowerCase().replace(/^check/, '');
if (!rawList) {
  const inlineListMatch = rawUsersInput.match(/(?:^|\s)check(\d+)(?=\s|$)/i);
  if (inlineListMatch) {
    rawList = inlineListMatch[1];
    rawUsersInput = rawUsersInput.replace(/(?:^|\s)check\d+(?=\s|$)/ig, ' ').trim();
  }
}
const usersInput = rawUsersInput;
const listId = (rawList && rawList !== '0' && rawList !== 'default') ? rawList.replace(/[^a-z0-9_-]/g, '') : '';
const listLabel = listId ? `List ${listId} (check${listId})` : 'Permanent List';
const accountsFileName = listId ? `accounts${listId}.txt` : 'accounts.txt';
const TG_TOKEN   = process.env.TG_TOKEN   || '8794354513:AAHKXWAM9K_xPE6i4z25LLyrinKx9t4v4ho';
const TG_CHAT_ID = process.env.TG_CHAT_ID || '1548646919';

async function sendTelegram(text) {
  if (!TG_TOKEN || !TG_CHAT_ID) return;
  try {
    const url = `https://api.telegram.org/bot${TG_TOKEN}/sendMessage`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: TG_CHAT_ID, text, parse_mode: 'Markdown' })
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      // Fallback to plain text if special characters (like backticks/underscores) break Markdown
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: TG_CHAT_ID, text })
      });
    }
  } catch (e) {
    console.error('Failed to send telegram notification:', e.message);
  }
}

async function main() {
  const accountsFile = path.join(__dirname, '..', accountsFileName);
  let current = [];
  if (fs.existsSync(accountsFile)) {
    current = fs.readFileSync(accountsFile, 'utf8')
      .split(/[\r\n,]+/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  const inputList = usersInput.split(/[\r\n,]+/).map(s => s.trim()).filter(Boolean);

  if (inputList.length === 0) {
    console.log('⚠️ No usernames provided to add or remove.');
    await sendTelegram(`⚠️ *${listLabel} Not Modified*: No usernames were provided.`);
    return;
  }

  if (action.includes('Add')) {
    const added = [];
    for (const u of inputList) {
      if (!current.some(c => c.toLowerCase() === u.toLowerCase())) {
        current.push(u);
        added.push(u);
      }
    }
    fs.writeFileSync(accountsFile, current.length ? current.join('\n') + '\n' : '', 'utf8');
    console.log(`✅ [${listLabel}] Added: ${added.join(', ')}`);
    console.log(`📋 [${listLabel}] Total: ${current.join(', ')}`);

    const msg = added.length > 0
      ? `✅ *${listLabel} Updated*\n➕ *Added:* \`${added.join(', ')}\`\n\n📋 *Total Accounts (${current.length}):*\n\`${current.join(', ')}\``
      : `ℹ️ *No Changes Made (${listLabel})*: \`${inputList.join(', ')}\` is already in this list.\n\n📋 *Current Accounts (${current.length}):*\n\`${current.join(', ')}\``;
    await sendTelegram(msg);

  } else if (action.includes('Remove')) {
    const removed = [];
    current = current.filter(c => {
      const match = inputList.some(u => u.toLowerCase() === c.toLowerCase());
      if (match) removed.push(c);
      return !match;
    });
    fs.writeFileSync(accountsFile, current.length ? current.join('\n') + '\n' : '', 'utf8');
    console.log(`🗑️ [${listLabel}] Removed: ${removed.join(', ')}`);
    console.log(`📋 [${listLabel}] Total: ${current.join(', ')}`);

    const listDisplay = current.length ? `\`${current.join(', ')}\`` : '_empty_';
    const msg = removed.length > 0
      ? `🗑️ *${listLabel} Updated*\n➖ *Removed:* \`${removed.join(', ')}\`\n\n📋 *Remaining Accounts (${current.length}):*\n${listDisplay}`
      : `ℹ️ *No Changes Made (${listLabel})*: \`${inputList.join(', ')}\` was not found in this list.\n\n📋 *Current Accounts (${current.length}):*\n${listDisplay}`;
    await sendTelegram(msg);
  }
}

main();
