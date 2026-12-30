const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');

function dbGet(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
    });
}

function dbAll(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
}

function dbRun(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function (err) {
            if (err) return reject(err);
            resolve({ lastID: this.lastID, changes: this.changes });
        });
    });
}

const ALL_DAY_SLOTS = [
    '11AM-11:30AM', '11:30AM-12PM', '12PM-12:30PM', '12:30PM-1PM',
    '1PM-1:30PM', '1:30PM-2PM', '2PM-2:30PM', '2:30PM-3PM',
    '3PM-3:30PM', '3:30PM-4PM', '4PM-4:30PM', '4:30PM-5PM',
    '5PM-5:30PM', '5:30PM-6PM', '6PM-6:30PM', '6:30PM-7PM',
    '7PM-7:30PM', '7:30PM-8PM', '8PM-8:30PM', '8:30PM-9PM',
    '9PM-9:30PM', '9:30PM-10PM', '10PM-10:30PM', '10:30PM-11PM'
];

async function isSlotTaken(db, itemName, bookingDate, bookingTime) {
    const b = await dbGet(
        db,
        "SELECT id FROM bookings WHERE item_name = ? AND booking_date = ? AND booking_time = ? AND status IN ('PAID', 'ATTENDED', 'CASH', 'PENDING')",
        [itemName, bookingDate, bookingTime]
    );
    if (b) return true;
    const prod = await dbGet(db, "SELECT status FROM products WHERE name = ?", [itemName]).catch(() => null);
    if (prod && ['unavailable', 'disabled', 'inactive', 'off', 'closed'].includes(String(prod.status || '').toLowerCase())) {
        return true;
    }
    const l = await dbGet(
        db,
        "SELECT id FROM simulator_slot_locks WHERE simulator_name = ? AND booking_date = ? AND booking_time = ?",
        [itemName, bookingDate, bookingTime]
    ).catch(() => null);
    if (l) return true;
    const cleanD = String(bookingDate || '').replace(/\s*\([^)]*\)\s*/g, '').trim();
    const dObj = new Date(`${cleanD} ${new Date().getFullYear()}`);
    const isoDate = !isNaN(dObj.getTime())
        ? `${dObj.getFullYear()}-${String(dObj.getMonth() + 1).padStart(2, '0')}-${String(dObj.getDate()).padStart(2, '0')}`
        : bookingDate;
    const normTime = (t) => String(t || '').toLowerCase().replace(/:00/g, '').replace(/\s+/g, '');
    const normStr = (s) => String(s || '').toLowerCase().trim();
    const blkRows = await dbAll(db, "SELECT simulator_name, booking_date, time_slot FROM blocked_slots", []).catch(() => []);
    console.log(`[DistrictSync] isSlotTaken check: sim="${itemName}" date="${bookingDate}" time="${bookingTime}" blkCount=${blkRows.length} sample=${JSON.stringify(blkRows.slice(0, 5))}`);
    const targetNorm = normTime(bookingTime);
    const targetSim = normStr(itemName);
    const targetDate1 = normStr(bookingDate);
    const targetDate2 = normStr(isoDate);
    const isBlocked = blkRows.some(r => {
        const s = normStr(r.simulator_name);
        const d = normStr(r.booking_date);
        const t = normTime(r.time_slot);
        const simMatch = s === 'all' || s === targetSim;
        const dateMatch = d === 'all' || d === targetDate1 || d === targetDate2 || d.includes(normStr(cleanD));
        const timeMatch = !t || t === 'all' || t.includes('entire') || t.includes('full') || t.includes('day') || t.includes('lock') || t.includes('close') || t === targetNorm;
        return simMatch && dateMatch && timeMatch;
    });
    return isBlocked;
}

async function resolveAvailableSlot(db, itemName, bookingDate, requestedTime) {
    const taken = await isSlotTaken(db, itemName, bookingDate, requestedTime);
    if (!taken) return { slot: requestedTime, shifted: false, waiting: false };

    const startIdx = ALL_DAY_SLOTS.findIndex(s => s.toLowerCase() === String(requestedTime || '').toLowerCase());
    const searchOrder = startIdx >= 0 ? ALL_DAY_SLOTS.slice(startIdx + 1) : ALL_DAY_SLOTS;

    for (const candidate of searchOrder) {
        if (!(await isSlotTaken(db, itemName, bookingDate, candidate))) {
            return { slot: candidate, shifted: true, waiting: false };
        }
    }
    return { slot: requestedTime, shifted: false, waiting: true };
}

async function ensureDistrictTables(db) {
    try {
        await dbRun(db, `
            CREATE TABLE IF NOT EXISTS district_email_sync_log (
                id SERIAL PRIMARY KEY,
                message_id TEXT,
                booking_code TEXT,
                order_id TEXT,
                subject TEXT,
                status TEXT,
                raw_error TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
    } catch (e) {
        await dbRun(db, `
            CREATE TABLE IF NOT EXISTS district_email_sync_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                message_id TEXT,
                booking_code TEXT,
                order_id TEXT,
                subject TEXT,
                status TEXT,
                raw_error TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);
    }
}

function formatDistrictDate(rawDateStr) {
    const clean = String(rawDateStr || '').split('|')[0].trim();
    const year = new Date().getFullYear();
    const parsed = new Date(`${clean} ${year}`);
    if (isNaN(parsed.getTime())) return clean;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return `${months[parsed.getMonth()]} ${parsed.getDate()} (${days[parsed.getDay()]})`;
}

function formatDistrictTimeSlot(rawDateStr) {
    const parts = String(rawDateStr || '').split('|');
    const timePart = (parts[1] || '').trim();
    const m = timePart.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
    if (!m) return timePart || '11:00AM-11:30AM';
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2] || '0', 10);
    const mer = m[3].toUpperCase();
    let start24 = h;
    if (mer === 'PM' && h !== 12) start24 += 12;
    if (mer === 'AM' && h === 12) start24 = 0;

    const endTotalMins = start24 * 60 + min + 30;
    const endH24 = Math.floor(endTotalMins / 60) % 24;
    const endMin = endTotalMins % 60;

    const fmt = (h24, mVal) => {
        const suffix = h24 >= 12 ? 'PM' : 'AM';
        const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
        return mVal === 0 ? `${h12}${suffix}` : `${h12}:${String(mVal).padStart(2, '0')}${suffix}`;
    };
    return `${fmt(start24, min)}-${fmt(endH24, endMin)}`;
}

async function mapDistrictSimulator(db, rawItemName, bookingDate, bookingTime) {
    const raw = String(rawItemName || '').trim();
    const lower = raw.toLowerCase();

    // Most specific match FIRST
    if (lower === 'flight sim pro (airbus edition)' || lower.includes('airbus')) {
        return { itemName: 'Flight Sim Pro (Airbus Edition)', players: 1, defaultPrice: 1770, unknown: false };
    }
    if (lower === 'flight sim pro (boeing edition)' || lower.includes('boeing')) {
        return { itemName: 'Flight Sim Pro (Boeing Edition)', players: 1, defaultPrice: 1770, unknown: false };
    }
    if (lower === 'rc flying sim' || lower.includes('rc flying')) {
        return { itemName: 'RC Flying Sim', players: 1, defaultPrice: 354, unknown: false };
    }
    if (lower === 'race sim f1' || lower.includes('race sim f1')) {
        return { itemName: 'Race Sim F1', players: 1, defaultPrice: 708, unknown: false };
    }
    if (lower === 'race sim gt' || lower.includes('race sim gt')) {
        return { itemName: 'Race Sim GT', players: 1, defaultPrice: 590, unknown: false };
    }
    if (lower === 'race sim beginner' || lower.includes('race sim beginner')) {
        return { itemName: 'Race Sim Beginner', players: 1, defaultPrice: 354, unknown: false };
    }
    if (lower === 'race sim jr & playstation ps5' || lower.includes('race sim jr')) {
        return { itemName: 'Race Sim Jr & PlayStation PS5', players: 1, defaultPrice: 708, unknown: false };
    }
    if (lower.includes('ps5') || lower.includes('playstation')) {
        const isTwoPlayers = lower.includes('2 player') || lower.includes('2 players');
        const players = isTwoPlayers ? 2 : 1;
        const defaultPrice = isTwoPlayers ? 708 : 472;

        // Check available PS5 station (Station One / Station Two)
        const candidates = ['PlayStation PS5 (Station One)', 'PlayStation PS5 (Station Two)', 'PlayStation PS5'];
        for (const cand of candidates) {
            const existing = await dbGet(
                db,
                "SELECT id FROM bookings WHERE item_name = ? AND booking_date = ? AND booking_time = ? AND status IN ('PAID', 'ATTENDED', 'CASH', 'PENDING')",
                [cand, bookingDate, bookingTime]
            );
            if (!existing) {
                return { itemName: cand, players, defaultPrice, unknown: false };
            }
        }
        return { itemName: 'PlayStation PS5 (Station One)', players, defaultPrice, unknown: false };
    }

    return { itemName: raw, players: 1, defaultPrice: 0, unknown: true };
}

function parseDistrictEmailBody(textBody) {
    const text = String(textBody || '').replace(/\r\n/g, '\n');

    const nameMatch = text.match(/(?:^|\n)\s*Name\s*[:\-]?\s*\n?\s*([^\n]+)/i);
    const emailMatch = text.match(/(?:^|\n)\s*Email\s*[:\-]?\s*\n?\s*([^\s\n]+@[^\s\n]+)/i);
    const phoneMatch = text.match(/(?:^|\n)\s*Phone\s*[:\-]?\s*\n?\s*([+\d\s\-()]{8,20})/i);
    const dateMatch = text.match(/DATE\s*[:\-]?\s*\n?\s*([A-Za-z]+\s+\d{1,2}\s*\|\s*\d{1,2}(?::\d{2})?\s*(?:AM|PM))/i);
    const totalMatch = text.match(/TOTAL\s*[:\-]?\s*(?:Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i);

    // Alphanumeric short booking code right above ITEMS
    let bookingCode = '';
    const codeAboveItems = text.match(/\b([A-Z0-9]{5,10})\b\s*\n+\s*ITEMS/i);
    if (codeAboveItems) bookingCode = codeAboveItems[1].trim().toUpperCase();

    // Parse ITEM | QUANTITY | AMOUNT rows (supports pipe-separated, space/tab-separated, and multi-line cells)
    const items = [];
    const itemSectionMatch = text.match(/ITEMS[\s\S]*?(?=TOTAL|$)/i);
    if (itemSectionMatch) {
        const lines = itemSectionMatch[0].split('\n').map(l => l.trim()).filter(Boolean);
        const filtered = lines.filter(l => !/^(ITEMS|ITEM|QUANTITY|QTY|AMOUNT|[-=]+)$/i.test(l));
        for (let i = 0; i < filtered.length; i++) {
            const line = filtered[i];
            const pipeMatch = line.match(/^(.+?)\s*\|\s*(\d+)\s*\|\s*(?:Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)$/i);
            if (pipeMatch) {
                items.push({
                    rawName: pipeMatch[1].trim(),
                    qty: parseInt(pipeMatch[2], 10) || 1,
                    amount: parseFloat(pipeMatch[3].replace(/,/g, '')) || 0
                });
                continue;
            }
            const spaceMatch = line.match(/^(.+?)\s{2,}(\d+)\s{2,}(?:Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)$/i);
            if (spaceMatch) {
                items.push({
                    rawName: spaceMatch[1].trim(),
                    qty: parseInt(spaceMatch[2], 10) || 1,
                    amount: parseFloat(spaceMatch[3].replace(/,/g, '')) || 0
                });
                continue;
            }
            const qtyXMatch = line.match(/^(\d+)\s*[×x]\s*(.+)$/i);
            if (qtyXMatch) {
                items.push({
                    rawName: qtyXMatch[2].trim(),
                    qty: parseInt(qtyXMatch[1], 10) || 1,
                    amount: 0
                });
                continue;
            }
            // Multi-line: Line i = Item Name, Line i+1 = Qty (digits), Line i+2 = Amount
            if (i + 2 < filtered.length && /^\d+$/.test(filtered[i + 1]) && /^(?:Rs\.?|₹)?\s*[\d,]+(?:\.\d{1,2})?$/i.test(filtered[i + 2])) {
                items.push({
                    rawName: line,
                    qty: parseInt(filtered[i + 1], 10) || 1,
                    amount: parseFloat(filtered[i + 2].replace(/[^\d.]/g, '')) || 0
                });
                i += 2;
            }
        }
    }

    const phoneDigits = phoneMatch ? phoneMatch[1].replace(/\D/g, '') : '';
    const phone10 = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : '';

    return {
        name: nameMatch ? nameMatch[1].trim() : 'District Guest',
        email: emailMatch ? emailMatch[1].trim() : '',
        phone: phone10 ? `+91${phone10}` : '',
        rawDate: dateMatch ? dateMatch[1].trim() : '',
        bookingDate: dateMatch ? formatDistrictDate(dateMatch[1]) : '',
        bookingTime: dateMatch ? formatDistrictTimeSlot(dateMatch[1]) : '',
        total: totalMatch ? parseFloat(totalMatch[1].replace(/,/g, '')) : 0,
        bookingCode,
        items
    };
}

function isStrictSimPodiumEmail(subject, text) {
    const combined = `${subject || ''}\n${text || ''}`.toLowerCase();
    const isPurchase = combined.includes('new purchase') || combined.includes('your purchases are below');
    if (!isPurchase) return { match: false, ignoreSilently: true };

    const isSimPodium =
        combined.includes('sim podium') ||
        combined.includes('racing & flight simulators') ||
        combined.includes('flight simulators');

    const isFunZone =
        combined.includes('funzone') ||
        combined.includes('fun zone') ||
        combined.includes('miniature world');

    if (isFunZone && !isSimPodium) return { match: false, ignoreSilently: true };
    if (!isSimPodium) return { match: false, ignoreSilently: true };
    return { match: true, ignoreSilently: false };
}

let _syncRunning = false;

async function syncDistrictEmails({ db, sendConfirmationEmail, getNextOrderNumber, rescanRecent = false }) {
    const host = process.env.DISTRICT_IMAP_HOST || 'imap.gmail.com';
    const port = parseInt(process.env.DISTRICT_IMAP_PORT || '993', 10);
    const user = process.env.DISTRICT_IMAP_USER;
    const pass = process.env.DISTRICT_IMAP_PASS;

    if (!user || !pass) {
        return { scanned: 0, imported: 0, skipped: 0, failed: 0, message: 'DISTRICT_IMAP_USER / DISTRICT_IMAP_PASS not configured' };
    }
    if (_syncRunning) {
        return { scanned: 0, imported: 0, skipped: 0, failed: 0, message: 'Sync already in progress' };
    }

    _syncRunning = true;
    let scanned = 0;
    let imported = 0;
    let skipped = 0;
    let failed = 0;

    const client = new ImapFlow({
        host,
        port,
        secure: port === 993,
        auth: { user, pass },
        logger: false
    });

    try {
        await ensureDistrictTables(db);
        const uidRow = await dbGet(db, "SELECT value FROM settings WHERE key = 'district_imap_last_uid'");
        let lastUid = uidRow ? parseInt(uidRow.value, 10) || 0 : 0;

        await client.connect();
        const lock = await client.getMailboxLock('INBOX');
        try {
            const allUids = await client.search({ all: true }, { uid: true });
            const targetUids = rescanRecent
                ? allUids.slice(-50)
                : (lastUid > 0 ? allUids.filter(u => u > lastUid) : allUids.slice(-50));
            console.log(`[DistrictSync] INBOX total=${allUids.length}, lastUid=${lastUid}, targetUids=${targetUids.length}, rescanRecent=${rescanRecent}`);
            const envelopes = [];
            if (targetUids.length > 0) {
                for await (const msg of client.fetch(targetUids.join(','), { uid: true, envelope: true }, { uid: true })) {
                    if (!rescanRecent && msg.uid <= lastUid) continue;
                    envelopes.push({
                        uid: msg.uid,
                        subject: msg.envelope?.subject || '',
                        fromAddr: (msg.envelope?.from || []).map(f => f.address || '').join(' ').toLowerCase(),
                        messageId: msg.envelope?.messageId || `uid_${msg.uid}`
                    });
                }
            }
            console.log(`[DistrictSync] Fetched ${envelopes.length} envelopes`);

            for (const env of envelopes) {
                const { uid, subject, fromAddr, messageId } = env;
                const msg = { uid };
                scanned++;
                if (uid > lastUid) lastUid = uid;
                const subjLower = subject.toLowerCase();

                const looksLikeDistrict =
                    fromAddr.includes('district.in') ||
                    subjLower.includes('district') ||
                    subjLower.includes('new purchase') ||
                    subjLower.includes('sim podium');

                if (!looksLikeDistrict) {
                    console.log(`[DistrictSync] Skip uid=${msg.uid} (not District): subj="${subject}" from="${fromAddr}"`);
                    skipped++;
                    continue;
                }

                // Check message_id deduplication before downloading full body (only skip if already imported)
                const dupMsg = await dbGet(db, "SELECT id FROM district_email_sync_log WHERE message_id = ? AND status = 'imported'", [messageId]);
                if (dupMsg) {
                    skipped++;
                    continue;
                }

                // Download full source once
                const full = await client.fetchOne(msg.uid, { source: true }, { uid: true });
                const parsed = await simpleParser(full.source);
                const textBody = parsed.text || parsed.html || '';

                const filterCheck = isStrictSimPodiumEmail(subject, textBody);
                if (!filterCheck.match) {
                    console.log(`[DistrictSync] Skip uid=${msg.uid} (strict filter): subj="${subject}"`);
                    skipped++;
                    continue;
                }

                const data = parseDistrictEmailBody(textBody);
                if (!data.bookingCode || !data.items.length || !data.bookingDate) {
                    const idx = textBody.toLowerCase().indexOf('items');
                    const snippet = idx >= 0 ? textBody.slice(idx, idx + 250).replace(/\n/g, '\\n') : 'NO ITEMS';
                    console.log(`[DistrictSync] Parse failed uid=${uid}: code="${data.bookingCode}" date="${data.bookingDate}" items=${data.items.length} snippet="${snippet}"`);
                    failed++;
                    await dbRun(
                        db,
                        "INSERT INTO district_email_sync_log (message_id, booking_code, subject, status, raw_error) VALUES (?, ?, ?, 'failed', ?)",
                        [messageId, data.bookingCode || '', subject, 'Could not parse booking code, date, or items']
                    );
                    continue;
                }

                const paymentRef = `DISTRICT ZOMATO: ${data.bookingCode}`;
                const dupCode = await dbGet(
                    db,
                    "SELECT id FROM bookings WHERE payment_ref = ? OR order_id LIKE ?",
                    [paymentRef, `%${data.bookingCode}%`]
                );
                if (dupCode) {
                    skipped++;
                    await dbRun(
                        db,
                        "INSERT INTO district_email_sync_log (message_id, booking_code, subject, status) VALUES (?, ?, ?, 'duplicate')",
                        [messageId, data.bookingCode, subject]
                    );
                    continue;
                }

                const orderNo = await getNextOrderNumber();
                const baseOrderId = `PAID_SP_${orderNo}`;
                const createdBookings = [];

                for (let idx = 0; idx < data.items.length; idx++) {
                    const it = data.items[idx];
                    const mapped = await mapDistrictSimulator(db, it.rawName, data.bookingDate, data.bookingTime);
                    const slotRes = await resolveAvailableSlot(db, mapped.itemName, data.bookingDate, data.bookingTime);
                    const finalSlot = slotRes.slot;
                    const finalStatus = slotRes.waiting ? 'PENDING' : 'PAID';

                    const rowOrderId = data.items.length > 1 ? `${baseOrderId}_${idx + 1}` : baseOrderId;
                    const itemPrice = it.amount > 0 ? it.amount : mapped.defaultPrice;
                    const tagParts = ['[District Zomato]'];
                    if (mapped.unknown) tagParts.push(`[Verify item: ${it.rawName}]`);
                    if (slotRes.shifted) tagParts.push(`[Orig Slot: ${data.bookingTime}]`, `[Auto-Shifted to ${finalSlot}]`);
                    if (slotRes.waiting) tagParts.push(`[Waiting List - No Slot Available]`, `[Orig Slot: ${data.bookingTime}]`);
                    const tags = tagParts.join(' ');

                    await dbRun(
                        db,
                        `INSERT INTO bookings (order_id, name, email, phone, item_name, price, booking_date, booking_time, status, players, payment_ref, applied_coupon, tags)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
                        [rowOrderId, data.name, data.email, data.phone, mapped.itemName, itemPrice, data.bookingDate, finalSlot, finalStatus, mapped.players, paymentRef, tags]
                    );

                    if (!slotRes.waiting) {
                        await dbRun(
                            db,
                            `INSERT INTO simulator_slot_locks (simulator_name, booking_date, booking_time, order_id)
                             VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
                            [mapped.itemName, data.bookingDate, finalSlot, rowOrderId]
                        ).catch(() => {});
                    }

                    createdBookings.push({
                        order_id: rowOrderId,
                        name: data.name,
                        email: data.email,
                        phone: data.phone,
                        item_name: mapped.itemName,
                        booking_date: data.bookingDate,
                        booking_time: finalSlot,
                        players: mapped.players,
                        price: itemPrice
                    });
                }

                await dbRun(
                    db,
                    "INSERT INTO district_email_sync_log (message_id, booking_code, order_id, subject, status) VALUES (?, ?, ?, ?, 'imported')",
                    [messageId, data.bookingCode, baseOrderId, subject]
                );

                if (sendConfirmationEmail && data.email) {
                    sendConfirmationEmail(createdBookings).catch(() => {});
                }

                console.log(`[DistrictSync] Imported uid=${uid} -> ${baseOrderId} (${data.bookingCode})`);
                imported++;
            }

            await dbRun(
                db,
                "INSERT INTO settings (key, value) VALUES ('district_imap_last_uid', ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
                [String(lastUid)]
            );
        } finally {
            lock.release();
        }
        await client.logout();
    } catch (err) {
        console.error('[DistrictSync] Error:', err.message);
        return { scanned, imported, skipped, failed: failed + 1, error: err.message };
    } finally {
        _syncRunning = false;
    }

    return { scanned, imported, skipped, failed };
}

module.exports = { syncDistrictEmails, ensureDistrictTables };
