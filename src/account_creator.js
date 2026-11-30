/**
 * Galaxy Account Creator
 * Registration is inside an iframe. Settings navigation is on the main page.
 * RC page (eye icon, Yes, RC text) is inside the iframe.
 */
const { chromium } = require('playwright');
const fs   = require('fs');
const path = require('path');

const TG_TOKEN    = process.env.TG_TOKEN   || '8794354513:AAHKXWAM9K_xPE6i4z25LLyrinKx9t4v4ho';
const TG_CHAT_ID  = process.env.TG_CHAT_ID || '1548646919';
const ACCOUNTS_LOG = path.join(__dirname, '..', 'created_accounts.txt');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── Non-colliding username generator ──────────────────────────────────────────
function getExistingUsernames() {
  const set = new Set();
  try {
    if (fs.existsSync(ACCOUNTS_LOG)) {
      const content = fs.readFileSync(ACCOUNTS_LOG, 'utf8');
      const matches = content.matchAll(/username=([^\s|]+)/g);
      for (const m of matches) set.add(m[1].toLowerCase());
    }
    const activeJsonPath = path.join(__dirname, '..', 'active_ids.json');
    if (fs.existsSync(activeJsonPath)) {
      const active = JSON.parse(fs.readFileSync(activeJsonPath, 'utf8'));
      active.forEach(a => a.username && set.add(a.username.toLowerCase()));
    }
  } catch (e) {}
  return set;
}

function buildUsername() {
  const existing = getExistingUsernames();
  
  const prefixes = [
    'neo', 'zen', 'sky', 'star', 'nova', 'apex', 'volt', 'cyber', 'aero', 'blaze',
    'shadow', 'titan', 'frost', 'pixel', 'turbo', 'echo', 'flux', 'vortex', 'solar', 'lunar'
  ];
  
  const bases = [
    'arjun','rahul','vikram','karan','rohit','aman','suraj','yash','harsh','akash',
    'vivek','kunal','mohit','sumit','tarun','ankit','shiv','ravi','gaurav','vishal',
    'kapil','ayush','deepak','neha','divya','riya','ananya','simran','kavya','ishita',
    'sanya','tanya','meera','nisha','komal','swati','jyoti','nidhi','alok','chirag',
    'dhruv','ishan','manish','mayank','pranav','rishabh','sahil','tanmay','utkarsh','varun',
    'bhavya','chetna','dipti','garima','kanak','mona','payal','rachna','shweta','tanvi',
    'aditya','kartik','devansh','shivam','samar','kabir','rehan','aarav','vihaan','reyansh'
  ];

  for (let attempt = 0; attempt < 150; attempt++) {
    const base = bases[Math.floor(Math.random() * bases.length)];
    const style = Math.floor(Math.random() * 3);
    let candidate = '';
    if (style === 0) {
      candidate = `${base}${Math.floor(Math.random() * 9000) + 1000}`;
    } else if (style === 1) {
      const pre = prefixes[Math.floor(Math.random() * prefixes.length)];
      candidate = `${pre}${base}${Math.floor(Math.random() * 900) + 100}`;
    } else {
      const randChar = String.fromCharCode(97 + Math.floor(Math.random() * 26));
      candidate = `${base}${Math.floor(Math.random() * 900) + 100}${randChar}`;
    }
    
    if (candidate.length > 14) candidate = candidate.slice(0, 14);

    if (!existing.has(candidate.toLowerCase())) {
      return candidate;
    }
  }

  return `gx${Date.now().toString(36).slice(-6)}${Math.floor(Math.random() * 90) + 10}`;
}

// ── Telegram notify ────────────────────────────────────────────────
async function sendTelegram(text) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body   : JSON.stringify({ chat_id: TG_CHAT_ID, text, parse_mode: 'Markdown' }),
    });
    const j = await res.json();
    if (j.ok) console.log('  ✅ Telegram sent');
    else       console.error('  TG error:', j.description);
  } catch (e) { console.error('  TG failed:', e.message); }
}

// ── Screenshot helper ──────────────────────────────────────────────
async function shot(page, name) {
  await page.screenshot({ path: `creator_${name}.png`, fullPage: true }).catch(() => {});
  console.log(`  📸 creator_${name}.png`);
}

// ── Find the game iframe (skip main frame, find child iframes) ────
async function getGameFrame(page, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    for (const f of page.frames()) {
      if (f === page.mainFrame()) continue; // skip main frame
      try {
        const ok = await f.evaluate(() =>
          document.querySelector('#reg_button_next, input, .mdc-button, .recovery_code') !== null
        ).catch(() => false);
        if (ok) return f;
      } catch {}
    }
    // Also check: are there ANY child frames at all?
    const childFrames = page.frames().filter(f => f !== page.mainFrame());
    if (childFrames.length === 0) await sleep(500); // wait for iframe to mount
    else await sleep(200);
  }
  return null;
}


// ── Find ANY loaded child iframe (used post-login) ─────────────────
async function getAnyChildFrame(page, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const children = page.frames().filter(f => f !== page.mainFrame());
    for (const f of children) {
      try {
        const ok = await f.evaluate(() =>
          document.body !== null && document.body.innerHTML.trim().length > 100
        ).catch(() => false);
        if (ok) return f;
      } catch {}
    }
    await sleep(400);
  }
  return null;
}

// ── Poll for element in a frame ─────────────────────────────────
async function waitForEl(frame, selector, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { const el = await frame.$(selector); if (el) return el; } catch {}
    await sleep(300);
  }
  return null;
}

// ── Robust click via dispatched events ────────────────────────────
async function frameClick(frame, selector) {
  await frame.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el) throw new Error('Not found: ' + sel);
    el.scrollIntoView({ block: 'center' });
    ['pointerdown','mousedown','pointerup','mouseup','click'].forEach(t =>
      el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }))
    );
    el.click();
  }, selector);
}

// ── Fill input (Vue/React-safe) ────────────────────────────────────
async function frameFill(frame, selector, value) {
  await frame.evaluate(([sel, val]) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error('Input not found: ' + sel);
    el.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, val);
    el.dispatchEvent(new Event('input',  { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, [selector, value]);
}

// ── Click any nav/settings item across page AND all frames ─────────
async function clickAcross(pageOrFrame, text, timeout = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const contexts = pageOrFrame.frames ? [pageOrFrame, ...pageOrFrame.frames()] : [pageOrFrame];
    for (const ctx of contexts) {
      // 1. Playwright getByText
      try {
        const loc = ctx.getByText(text, { exact: true }).first();
        if (await loc.isVisible({ timeout: 500 }).catch(() => false)) {
          await loc.click({ timeout: 2000 });
          console.log(`  ✅ Clicked: "${text}"`);
          return true;
        }
      } catch {}

      // 2. Playwright locator with text regex
      try {
        const loc = ctx.locator('span, p, a, div, li, b').filter({ hasText: new RegExp(`^${text}$`, 'i') }).first();
        if (await loc.isVisible({ timeout: 500 }).catch(() => false)) {
          await loc.click({ timeout: 2000 });
          console.log(`  ✅ Clicked (locator): "${text}"`);
          return true;
        }
      } catch {}

      // 3. evaluate fallback — finding elements by text and clicking clickable ancestor
      try {
        const result = await ctx.evaluate(txt => {
          const tags = ['span', 'p', 'a', 'div', 'li', 'b'];
          const all = [...document.querySelectorAll(tags.join(','))];
          const el = all.find(e => {
            if (e.textContent.trim().toLowerCase() !== txt.toLowerCase()) return false;
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
          if (!el) return false;
          const target = el.closest('a[href], a[data-href], a, li, [data-href]') || el.parentElement || el;
          target.scrollIntoView({ block: 'center' });
          ['pointerdown','mousedown','pointerup','mouseup','click'].forEach(t =>
            target.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }))
          );
          target.click();
          return true;
        }, text);
        if (result) {
          console.log(`  ✅ Clicked (eval): "${text}"`);
          return true;
        }
      } catch {}
    }
    await sleep(500);
  }

  console.log(`  ⚠️  "${text}" not found`);
  return false;
}

// ── Click Yes/No dialog — checks main page + all frames ───────────
async function clickYes(page, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const contexts = [page, ...page.frames()];
    for (const ctx of contexts) {
      const ok = await ctx.evaluate(() => {
        const el = document.querySelector('#yes_btn')
          || document.querySelector('button#yes_btn')
          || [...document.querySelectorAll('button')].find(b => /^yes$/i.test(b.textContent.trim()));
        if (el) {
          el.scrollIntoView({ block: 'center' });
          ['pointerdown','mousedown','pointerup','mouseup','click'].forEach(t =>
            el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }))
          );
          el.click();
          return true;
        }
        return false;
      }).catch(() => false);
      if (ok) return true;
    }
    await sleep(400);
  }
  return false;
}

// ── Read the RC — tries main page + every iframe ──────────────────
async function readRC(page, username, timeout = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const contexts = [page, ...page.frames()];
    for (const ctx of contexts) {
      const rc = await ctx.evaluate((u) => {
        // 1. Check data-clipboard-text or value on copy buttons/inputs
        for (const el of document.querySelectorAll('[data-clipboard-text], [data-text], input[readonly]')) {
          const val = el.getAttribute('data-clipboard-text') || el.getAttribute('data-text') || el.value;
          if (val && /^[a-z0-9]{8,12}$/i.test(val.trim()) && val.trim().toLowerCase() !== u.toLowerCase()) {
            return val.trim();
          }
        }

        // 2. Look inside recovery code card containers
        const containers = document.querySelectorAll('[class*="recovery_code"], [class*="recoveryCode"], [class*="recovery-code"]');
        for (const c of containers) {
          for (const el of c.querySelectorAll('p, span, div, b')) {
            const t = el.textContent.trim();
            if (/^[a-z0-9]{8,12}$/i.test(t)
                && t.toLowerCase() !== u.toLowerCase()
                && !/^(recovery|code|change|copy|cancel|security|settings|select|status)$/i.test(t)) {
              return t;
            }
          }
        }

        // 3. Any element near "Recovery code" text
        const labels = [...document.querySelectorAll('span, p, div, label')].filter(e => /^recovery code$/i.test(e.textContent.trim()));
        for (const lbl of labels) {
          const parent = lbl.parentElement || lbl;
          for (const el of parent.querySelectorAll('*')) {
            const t = el.textContent.trim();
            if (/^[a-z0-9]{8,12}$/i.test(t)
                && t.toLowerCase() !== u.toLowerCase()
                && !/^(recovery|code|change|copy|cancel|security|settings|select|status)$/i.test(t)) {
              return t;
            }
          }
        }

        return null;
      }, username).catch(() => null);
      if (rc) return rc;
    }
    await sleep(800);
  }
  return null;
}

// ════════════════════════════════════════════════════════════════════
async function main() {
  const username = buildUsername();
  console.log(`\n🚀 Galaxy Account Creator`);
  console.log(`   Username: "${username}"\n`);

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport : { width: 1280, height: 900 },
  });
  const page = await context.newPage();

  try {
    // ── 1. Load page ───────────────────────────────────────────────
    console.log('📍 Loading page...');
    await page.goto('https://galaxy.mobstudio.ru/web/', {
      waitUntil: 'networkidle', timeout: 60000,
    }).catch(e => console.log('  goto warn:', e.message));
    await sleep(3000);
    await shot(page, '1_landing');

    // ── 2. Cookie banner ───────────────────────────────────────────
    console.log('  🍪 Cookie...');
    await page.evaluate(() => {
      const el = [...document.querySelectorAll('a,button')]
        .find(e => /^accept$/i.test(e.textContent.trim()));
      if (el) el.click();
    });
    await sleep(1500);

    // ── 3. Create character ────────────────────────────────────────
    console.log('  👤 Create character...');
    for (let i = 0; i < 12; i++) {
      const done = await page.evaluate(() => {
        const el = [...document.querySelectorAll('a,button')]
          .find(e => /create character/i.test(e.textContent.trim()));
        if (el) { el.click(); return true; }
        return false;
      });
      if (done) { console.log('  ✅ Clicked Create character'); break; }
      await sleep(1000);
    }
    // Wait for the SPA transition + iframe to appear in DOM
    await sleep(3000);
    try { await page.waitForSelector('iframe', { timeout: 20000 }); } catch {}
    await sleep(3000); // extra buffer for iframe content to fully load
    await shot(page, '2_after_create');


    // ── 4. Get game iframe ─────────────────────────────────────────
    console.log('  🖼️  Finding iframe...');
    const frame = await getGameFrame(page, 30000);
    if (!frame) throw new Error('Game iframe not found');

    console.log(`  ✅ Frame: ${frame.url()}`);

    // ── 5. Click NEXT (gender → username) ─────────────────────────
    console.log('  👉 NEXT button...');
    const nextEl = await waitForEl(frame, '#reg_button_next', 15000);
    if (!nextEl) throw new Error('NEXT button not found');
    await sleep(500);
    await frameClick(frame, '#reg_button_next');
    console.log('  ✅ Clicked NEXT');
    await sleep(3000);
    await shot(page, '3_after_next');

    // ── 6 & 7. Fill username & Finish with collision retry ─────────────────
    let currentUsername = username;
    let registrationAccepted = false;

    for (let attempt = 1; attempt <= 5; attempt++) {
      console.log(`  ✏️  Typing username "${currentUsername}" (attempt ${attempt}/5)...`);
      await waitForEl(frame, 'input#nick_input-text, input[name="nick"], input', 15000);

      // Clear previous value thoroughly
      await frame.evaluate(() => {
        const inp = document.querySelector('input#nick_input-text')
          || document.querySelector('input[name="nick"]')
          || document.querySelector('input');
        if (inp) {
          inp.value = '';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }).catch(() => {});

      await frameFill(frame, 'input#nick_input-text', currentUsername).catch(() =>
        frameFill(frame, 'input[name="nick"]', currentUsername).catch(() =>
          frameFill(frame, 'input', currentUsername)
        )
      );
      console.log('  ✅ Username typed');
      await sleep(2000);
      await shot(page, `4_username_try_${attempt}`);

      console.log('  🏁 Clicking Finish...');
      const finished = await frame.evaluate(() => {
        const el = document.querySelector('#registration_button')
          || [...document.querySelectorAll('a,button')]
            .find(e => /finish|skip and enter/i.test(e.textContent.trim()));
        if (el) {
          el.scrollIntoView({ block: 'center' });
          ['pointerdown','mousedown','pointerup','mouseup','click'].forEach(t =>
            el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }))
          );
          el.click();
          return el.textContent.trim();
        }
        return null;
      });

      if (!finished) {
        console.log('  ⚠️ Finish button already gone, registration might have proceeded.');
        registrationAccepted = true;
        break;
      }

      await sleep(3500);

      // Check if registration proceeded (either Agree dialog appeared, or registration_button disappeared)
      const isRegButtonStillThere = await frame.evaluate(() => {
        const el = document.querySelector('#registration_button');
        return el && el.offsetParent !== null;
      }).catch(() => false);

      const hasAgreeDialog = await page.evaluate(() => {
        return !!(document.querySelector('button[data-mdc-dialog-action="accept"]')
          || document.querySelector('.mdc-dialog--open')
          || [...document.querySelectorAll('button')].find(e => /^agree$/i.test(e.textContent.trim())));
      }).catch(() => false);

      if (!isRegButtonStillThere || hasAgreeDialog) {
        console.log(`  🎉 Username "${currentUsername}" accepted!`);
        username = currentUsername;
        registrationAccepted = true;
        break;
      }

      // Check for on-screen error
      const errorText = await frame.evaluate(() => {
        const err = document.querySelector('.error, .alert, .mdc-text-field-helper-text, .toast, .notification');
        return err ? err.textContent.trim() : '';
      }).catch(() => '');

      console.log(`  ⚠️ Username "${currentUsername}" rejected/taken! ${errorText ? `(Error: ${errorText})` : ''} Generating new unique username...`);
      currentUsername = buildUsername();
      await sleep(1500);
    }

    if (!registrationAccepted) {
      await shot(page, 'fail_username_collision');
      throw new Error('Failed to register username after 5 attempts (collisions/taken)');
    }

    await shot(page, '5_after_finish');

    // ── 8. Agree (ToS dialog — main page) ─────────────────────────
    console.log('  📜 Agree...');
    for (let i = 0; i < 20; i++) {
      const agreed = await page.evaluate(() => {
        const el = document.querySelector('button[data-mdc-dialog-action="accept"]')
          || document.querySelector('.mdc-dialog--open button:last-child')
          || [...document.querySelectorAll('button')].find(e => /^agree$/i.test(e.textContent.trim()));
        if (el) { el.click(); return true; }
        return false;
      });
      if (agreed) { console.log('  ✅ Agreed'); break; }
      const agreedF = await frame.evaluate(() => {
        const el = document.querySelector('button[data-mdc-dialog-action="accept"]')
          || [...document.querySelectorAll('button')].find(e => /^agree$/i.test(e.textContent.trim()));
        if (el) { el.click(); return true; }
        return false;
      }).catch(() => false);
      if (agreedF) { console.log('  ✅ Agreed (frame)'); break; }
      await sleep(500);
    }
    await sleep(4000);
    await shot(page, '6_after_agree');

    // ── 9. Get FRESH frame (post-login, needs flexible finder) ──────────
    console.log('  🖼️  Getting fresh frame after login...');
    const childF = await getAnyChildFrame(page, 25000);
    const mainFrame = childF || page;
    console.log('  ✅ Context ready');
    await sleep(2000);

    // ── 10. Open hamburger menu if needed ───────────────────────────
    console.log('  ☰ Opening menu (if needed)...');
    for (const ctx of [page, mainFrame]) {
      await ctx.evaluate(() => {
        const ham = document.querySelector('.mdc-top-app-bar__navigation-icon')
          || document.querySelector('button[aria-label*="menu" i]')
          || document.querySelector('button.mdc-icon-button')
          || [...document.querySelectorAll('button')].find(b => b.className.includes('navigation'));
        if (ham) ham.click();
      }).catch(() => {});
    }
    await sleep(1500);

    // ── 11. Settings ───────────────────────────────────────────────
    console.log('  ⚙️  Settings...');
    await clickAcross(page, 'Settings', 12000);
    await sleep(3000);
    await shot(page, '7_settings');

    // ── 12. Security ───────────────────────────────────────────────
    console.log('  🔒 Security...');
    await clickAcross(page, 'Security', 12000);
    await sleep(3000);
    await shot(page, '8_security');

    // ── 13. Recovery code link ─────────────────────────────────────
    console.log('  🔑 Recovery code...');
    await clickAcross(page, 'Recovery code', 12000);
    await sleep(3000);
    await shot(page, '9_rc_page');

    // ── 14. Click eye icon to reveal RC (across all contexts) ──────
    console.log('  👁  Eye icon...');
    let eyeDone = false;
    for (let i = 0; i < 30 && !eyeDone; i++) {
      const contexts = [page, ...page.frames()];
      for (const ctx of contexts) {
        eyeDone = await ctx.evaluate(() => {
          const el = document.querySelector('.recovery_code_control .component_svg_icon')
            || document.querySelector('.recovery_code-content-btn .component_svg_icon')
            || document.querySelector('[style*="visibility.svg"]')
            || document.querySelector('.recovery_code_control div')
            || document.querySelector('.recovery_code_control [style*="mask"]');
          if (!el) return false;
          el.scrollIntoView({ block: 'center' });
          ['pointerdown','mousedown','pointerup','mouseup','click'].forEach(t =>
            el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }))
          );
          el.click();
          return true;
        }).catch(() => false);
        if (eyeDone) break;
      }
      if (!eyeDone) await sleep(400);
    }
    console.log(eyeDone ? '  ✅ Eye clicked' : '  ⚠️  Eye not found');
    await sleep(1500);
    await shot(page, '10_after_eye');

    // ── 15. Click Yes ──────────────────────────────────────────────
    console.log('  ✅ Yes...');
    const yesDone = await clickYes(page, 15000);
    console.log(yesDone ? '  ✅ Yes clicked' : '  ⚠️  Yes not found');
    await sleep(2500);
    await shot(page, '11_after_yes');

    // ── 16. Read RC ────────────────────────────────────────────────
    console.log('  🔑 Reading RC...');
    const rc = await readRC(page, username, 25000);
    await shot(page, '12_final');

    // ── 17. Save & notify ──────────────────────────────────────────
    if (rc) {
      const line = `${new Date().toISOString()} | username=${username} | rc=${rc}\n`;
      fs.appendFileSync(ACCOUNTS_LOG, line, 'utf8');
      console.log('\n  💾', line.trim());
      await sendTelegram(
        `🌌 *Galaxy Account Creator*\n\n` +
        `✅ Account created!\n` +
        `👤 Username: \`${username}\`\n` +
        `🔑 RC: \`${rc}\`\n\n` +
        `💾 Saved to \`created_accounts.txt\``
      );
    } else {
      console.log('\n  ⚠️  RC not captured — check screenshots');
      await sendTelegram(
        `⚠️ *Galaxy Account Creator*\n\n` +
        `Account \`${username}\` created but RC not detected.\n` +
        `Check GitHub Actions screenshots.`
      );
    }

  } catch (err) {
    console.error('\n❌ Fatal:', err.message);
    await shot(page, 'fatal_error').catch(() => {});
    await sendTelegram(`❌ *Creator failed*\n\`${err.message}\``);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

if (require.main === module) main();
module.exports = { createAccount: main, buildUsername };
