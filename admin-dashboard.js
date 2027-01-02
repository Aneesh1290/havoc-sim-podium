const token = localStorage.getItem('admin_token');
if (!token) window.location.href = "/admin-login";

// ==========================================
// THEME MANAGER (Light / Dark Mode)
// ==========================================
function updateThemeUI(theme) {
    const isLight = theme === 'light';
    const toggleBtns = document.querySelectorAll('.theme-toggle-btn');
    toggleBtns.forEach(btn => {
        const icon = btn.querySelector('.theme-icon');
        const text = btn.querySelector('.theme-text');
        if (icon) icon.textContent = isLight ? '☀️' : '🌙';
        if (text) text.textContent = isLight ? 'Light Mode' : 'Dark Mode';
        btn.setAttribute('title', isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode');
    });
}

function initAdminTheme() {
    // Default to 'light' to match the user request and public site
    const savedTheme = localStorage.getItem('admin_theme') || 'light';
    if (savedTheme === 'light') {
        document.body.classList.add('light-theme');
    } else {
        document.body.classList.remove('light-theme');
    }
    updateThemeUI(savedTheme);
}

window.toggleAdminTheme = function() {
    const isCurrentlyLight = document.body.classList.contains('light-theme');
    const newTheme = isCurrentlyLight ? 'dark' : 'light';
    if (newTheme === 'light') {
        document.body.classList.add('light-theme');
    } else {
        document.body.classList.remove('light-theme');
    }
    localStorage.setItem('admin_theme', newTheme);
    updateThemeUI(newTheme);
};

// Immediate invocation for clean page paint
if (document.body) {
    initAdminTheme();
} else {
    document.addEventListener('DOMContentLoaded', initAdminTheme);
}

const BACKEND_URL = '';

// API Wrapper with Auth Header
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

async function fetchAuth(url, options = {}) {
    const headers = {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...options.headers
    };
    const res = await fetch(`${BACKEND_URL}${url}`, { ...options, headers });
    if (res.status === 401) {
        localStorage.removeItem('admin_token');
        window.location.href = "/admin-login";
    }
    return res;
}

// ---- Setup 2FA Flow ----
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('setup') === 'true') {
    const modal = document.getElementById('totpModal');
    const qrImg = document.getElementById('qrCodeImg');
    const btnVerify = document.getElementById('btnVerifyTotp');
    const inputCode = document.getElementById('totpVerifyCode');
    const errorMsg = document.getElementById('totpError');
    let currentSecret = '';

    modal.style.display = 'flex';

    fetchAuth('/api/admin/setup-2fa').then(r => r.json()).then(data => {
        if (data.error) {
            alert(data.error);
            modal.style.display = 'none';
        } else {
            qrImg.src = data.qrCodeUrl;
            currentSecret = data.secret;
        }
    });

    btnVerify.addEventListener('click', async () => {
        const code = inputCode.value.trim();
        if (!code) return;

        const res = await fetchAuth('/api/admin/confirm-2fa', {
            method: 'POST',
            body: JSON.stringify({ token: code, secret: currentSecret })
        });
        const data = await res.json();
        
        if (data.success) {
            alert('2FA Setup Successful! Please login again with your new code.');
            localStorage.removeItem('admin_token');
            window.location.href = "/admin-login";
        } else {
            errorMsg.textContent = data.error || 'Verification failed';
            errorMsg.style.display = 'block';
        }
    });
}



// ---- Mobile Sidebar Drawer Toggle ----
const adminSidebar = document.getElementById('adminSidebar');
const mobileMenuToggle = document.getElementById('mobileMenuToggle');
const sidebarBackdrop = document.getElementById('sidebarBackdrop');

function closeMobileSidebar() {
    if (adminSidebar) adminSidebar.classList.remove('mobile-open');
    if (sidebarBackdrop) sidebarBackdrop.classList.remove('show');
}

function openMobileSidebar() {
    if (adminSidebar) adminSidebar.classList.add('mobile-open');
    if (sidebarBackdrop) sidebarBackdrop.classList.add('show');
}

if (mobileMenuToggle) {
    mobileMenuToggle.addEventListener('click', () => {
        if (adminSidebar && adminSidebar.classList.contains('mobile-open')) {
            closeMobileSidebar();
        } else {
            openMobileSidebar();
        }
    });
}

if (sidebarBackdrop) {
    sidebarBackdrop.addEventListener('click', closeMobileSidebar);
}

// ---- Tabs ----
const tabs = document.querySelectorAll('.nav-btn[data-target]');
const contents = document.querySelectorAll('.tab-content');

tabs.forEach(tab => {
    tab.addEventListener('click', () => {
        tabs.forEach(t => t.classList.remove('active'));
        contents.forEach(c => c.classList.remove('active'));
        
        // Reset order details view and inline display style of bookings tab
        document.getElementById('order-details-view').classList.remove('active');
        document.getElementById('tab-bookings').style.display = '';
        
        // Hide product modal and options modal if they are open
        const productModal = document.getElementById('productModal');
        if (productModal) productModal.style.display = 'none';
        
        const optionModal = document.getElementById('shopifyOptionModal');
        if (optionModal) optionModal.style.display = 'none';
        
        tab.classList.add('active');
        document.getElementById(tab.getAttribute('data-target')).classList.add('active');

        // Automatically close mobile sidebar drawer on phone screens when a section is selected
        if (window.innerWidth <= 900) {
            closeMobileSidebar();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    });
});

// ---- Logout ----
document.getElementById('logoutBtn').addEventListener('click', () => {
    localStorage.removeItem('admin_token');
    window.location.href = "/admin-login";
});

// ---- Fetch Data ----
window.allBookings = []; // cache for frontend filtering
window.selectedBookings = new Set(); // store selected order IDs for bulk actions

async function loadBookings() {
    const res = await fetchAuth('/api/admin/bookings');
    let rawBookings = await res.json();
    if (Array.isArray(rawBookings)) {
        rawBookings.forEach(b => {
            if (String(b.order_id || '').includes('_FZ_')) {
                b.price = 0;
                b.amount_due = 0;
            }
        });
    }
    window.allBookings = Array.isArray(rawBookings) ? rawBookings : [];

    // Check if URL contains ?slot=... or ?date=... from WhatsApp slot alerts
    const searchParams = new URLSearchParams(window.location.search);
    const filterSlot = searchParams.get('slot');
    const filterDate = searchParams.get('date');
    if (searchParams.get('filter') === 'upcoming') {
        const todayMid = new Date();
        todayMid.setHours(0, 0, 0, 0);
        window.allBookings = window.allBookings.filter(b => {
            const clean = String(b.booking_date || '').replace(/\s*\([^)]*\)\s*/g, '').trim();
            const d = new Date(`${clean} ${todayMid.getFullYear()}`);
            return !isNaN(d.getTime()) && d >= todayMid;
        });
    }

    if (filterSlot || (filterDate && filterDate !== 'Today')) {
        const filtered = window.allBookings.filter(b => {
            let matchSlot = true;
            let matchDate = true;
            if (filterSlot) {
                const s = (b.booking_time || '').toLowerCase().replace(/\s+/g, '');
                const target = filterSlot.toLowerCase().replace(/\s+/g, '');
                matchSlot = s.includes(target) || target.includes(s);
            }
            if (filterDate && filterDate !== 'Today') {
                const d = (b.booking_date || '').toLowerCase();
                const targetD = filterDate.toLowerCase();
                matchDate = d.includes(targetD) || targetD.includes(d);
            }
            return matchSlot && matchDate;
        });
        renderBookings(filtered);
    } else {
        renderBookings(window.allBookings);
    }

    if (typeof renderInventory === 'function' && typeof inventoryData !== 'undefined') {
        renderInventory(inventoryData);
    }
    updateAnalyticsSummary(window.allBookings);
    if (typeof loadInventoryReport === 'function') {
        loadInventoryReport();
    }
}

function updateBookingSourceCounts() {
    if (!Array.isArray(window.allBookings)) return;
    const total = window.allBookings.length;
    const dzCount = window.allBookings.filter(b =>
        String(b.tags || '').includes('District Zomato') ||
        String(b.payment_ref || '').toUpperCase().startsWith('DISTRICT ZOMATO:') ||
        (b.items || []).some(it => String(it.tags || '').includes('District Zomato') || String(it.payment_ref || '').toUpperCase().startsWith('DISTRICT ZOMATO:'))
    ).length;
    const waitCount = window.allBookings.filter(b =>
        String(b.tags || '').includes('Waiting List') ||
        (b.items || []).some(it => String(it.tags || '').includes('Waiting List'))
    ).length;
    const recCount = window.allBookings.filter(b =>
        String(b.tags || '').includes('[Reconciled]') ||
        (b.items || []).some(it => String(it.tags || '').includes('[Reconciled]'))
    ).length;
    const allBtn = document.getElementById('filterSourceAllBtn');
    const dzBtn = document.getElementById('filterSourceDistrictBtn');
    const waitBtn = document.getElementById('filterSourceWaitingBtn');
    const recBtn = document.getElementById('filterSourceReconciledBtn');
    if (allBtn) allBtn.textContent = `All Bookings (${total})`;
    if (dzBtn) dzBtn.textContent = `District Zomato (${dzCount})`;
    if (waitBtn) waitBtn.textContent = `⏳ Waiting List (${waitCount})`;
    if (recBtn) recBtn.textContent = `✓ Reconciled (${recCount})`;
}

function renderBookings(bookingsToRender) {
    updateBookingSourceCounts();
    window.currentBookings = bookingsToRender;
    const tbody = document.getElementById('bookingsTableBody');
    
    // Clear selections when re-rendering
    window.selectedBookings.clear();
    updateBulkActionsUI();
    const selectAllCheckbox = document.getElementById('selectAllBookings');
    if (selectAllCheckbox) selectAllCheckbox.checked = false;

    const countHeader = document.getElementById('bookingCountHeader');
    const countToolbar = document.getElementById('bookingCountToolbar');
    if (countHeader) countHeader.textContent = bookingsToRender.length;
    if (countToolbar) countToolbar.textContent = `(${bookingsToRender.length})`;
    
    // Analytics summary is now updated per 30 days, not based on table filters


    tbody.innerHTML = '';
    if (!bookingsToRender.length) {
        tbody.innerHTML = '<tr><td colspan="6" style="padding:3rem; text-align:center; color:rgba(255,255,255,0.35);">No bookings found</td></tr>';
        return;
    }
    
    const groupedMap = new Map();
    bookingsToRender.forEach(b => {
        // Multi-item bookings have order_id ending in _0, _1, etc.
        // Formats:
        // New: PAYDUE_SP_40 or PAYDUE_SP_40_0, PAID_SP_40 or PAID_SP_40_0
        // Old: PAYDUE_18OCT26_39 or PAYDUE_18OCT26_39_0
        let baseId = b.order_id || '';
        const parts = baseId.split('_');
        if ((parts[1] === 'SP' || parts[1] === 'FZ') && parts.length >= 4) {
            baseId = parts.slice(0, 3).join('_');
        } else if (parts.length >= 4 && !baseId.startsWith('PAYDUE_FZ_') && !baseId.startsWith('PAID_FZ_')) {
            baseId = parts.slice(0, 3).join('_');
        }
        if (!groupedMap.has(baseId)) {
            groupedMap.set(baseId, {
                order_id: baseId,
                name: b.name,
                email: b.email,
                phone: b.phone,
                status: b.status,
                created_at: b.created_at,
                items: [],
                total_price: 0,
                booking_date: b.booking_date,
                booking_time: b.booking_time
            });
        }
        const g = groupedMap.get(baseId);
        g.items.push(b);
        g.total_price += (parseFloat(b.price) || 0);
    });
    
    const groupedArray = Array.from(groupedMap.values());
    
    if (countHeader) countHeader.textContent = groupedArray.length;
    if (countToolbar) countToolbar.textContent = `(${groupedArray.length})`;

    groupedArray.forEach(b => {
        const itemStatuses = b.items.map(i => (i.status || '').toUpperCase());
        const hasAttended = itemStatuses.some(s => s === 'ATTENDED');
        const hasNoShow = itemStatuses.some(s => s === 'NO_SHOW');
        const isPayDueOrder = String(b.order_id || '').startsWith('PAYDUE_') || Boolean(b.items.some(i => i.payment_ref === 'PAYDUE' || String(i.order_id || '').startsWith('PAYDUE_')));
        const isPaidOrderPrefix = String(b.order_id || '').startsWith('PAID_');
        const hasRefunded = itemStatuses.some(s => s === 'REFUNDED');
        const hasPaid = (!isPayDueOrder && itemStatuses.some(s => s === 'PAID' || s === 'SUCCESS')) || isPaidOrderPrefix;
        const hasPending = itemStatuses.some(s => s === 'PENDING') || isPayDueOrder;
        const allCancelled = itemStatuses.length > 0 && itemStatuses.every(s => s === 'CANCELLED' || s === 'REFUNDED' || s === 'FAILED');

        let paymentBadge = 'PAID';
        let fulfillBadge = 'UNFULFILLED';

        // Payment status determination:
        // Cancelled bookings must preserve their payment status (PAID stays PAID, UNPAID stays UNPAID).
        // Only if refunded is it marked REFUNDED.
        const hasItemAmountDue = b.items.some(i => (parseFloat(i.amount_due) || 0) > 0.01);
        if (hasRefunded) {
            paymentBadge = 'REFUNDED';
        } else if (hasItemAmountDue) {
            paymentBadge = 'BALANCE DUE';
        } else if (hasPaid || hasAttended) {
            paymentBadge = 'PAID';
        } else if (hasPending || isPayDueOrder) {
            paymentBadge = 'UNPAID';
        } else {
            paymentBadge = 'PAID';
        }

        // Fulfillment status determination:
        if (allCancelled) {
            fulfillBadge = 'CANCELED';
        } else if (hasAttended) {
            fulfillBadge = 'FULFILLED';
        } else if (hasNoShow) {
            fulfillBadge = 'NO SHOW';
        } else {
            fulfillBadge = 'UNFULFILLED';
        }
        
        // Pick CSS classes for the badges based on the text
        const getBadgeClass = (text) => {
            if (text === 'PAID') return 'badge-paid';
            if (text === 'UNPAID' || text === 'PENDING') return 'badge-pending';
            if (text === 'CASH') return 'badge-cash';
            if (text === 'FULFILLED' || text === 'ATTENDED') return 'badge-attended';
            if (text === 'NO SHOW' || text === 'NO_SHOW') return 'badge-noshow';
            if (text === 'UNFULFILLED') return 'badge-pending';
            if (text === 'REFUNDED') return 'badge-refunded';
            if (text === 'CANCELED' || text === 'CANCELLED') return 'badge-cancelled';
            return 'badge-pending';
        };

        // Date Formatting
        let dateFormatted = b.booking_date || '-';
        let timeFormatted = b.booking_time || '-';
        if (b.booking_date && b.booking_time) {
            try {
                const d = new Date(`${b.booking_date}T${b.booking_time}`);
                if (!isNaN(d.getTime())) {
                    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
                    const month = monthNames[d.getMonth()];
                    const day = d.getDate();
                    const weekday = dayNames[d.getDay()];
                    dateFormatted = `${month} ${day} (${weekday})`;

                    const formatTimeStr = (dateObj) => {
                        let h = dateObj.getHours();
                        let m = dateObj.getMinutes();
                        let ampm = h >= 12 ? 'PM' : 'AM';
                        h = h % 12; h = h ? h : 12;
                        return m === 0 ? `${h}${ampm}` : `${h}:${m.toString().padStart(2, '0')}${ampm}`;
                    };
                    const startTime = formatTimeStr(d);
                    d.setMinutes(d.getMinutes() + 30);
                    const endTime = formatTimeStr(d);
                    timeFormatted = `${startTime}-${endTime}`;
                }
            } catch(e) {}
        }
        
        let itemNameDisplay = b.items.length > 1 ? `${b.items.length} Items` : (b.items[0].item_name || 'Simulator');
        let dateDisplay = b.items.length > 1 ? 'Multiple Dates' : dateFormatted;
        let timeDisplay = b.items.length > 1 ? 'Multiple Times' : timeFormatted;

        const tr = document.createElement('tr');
        tr.setAttribute('data-order-id', b.order_id);
        tr.style.cursor = 'pointer';
        tr.onclick = (e) => {
            // Prevent opening details if clicking on actions dropdown or delete or checkbox
            if(e.target.closest('.custom-dropdown') || e.target.closest('.btn-delete') || e.target.type === 'checkbox') return;
            openOrderDetails(b.order_id);
        };
        let placedDateObj = new Date();
        const firstCreated = b.items[0]?.created_at;
        if(firstCreated) {
            if (firstCreated instanceof Date) {
                placedDateObj = firstCreated;
            } else if (typeof firstCreated === 'string') {
                let dStr = firstCreated;
                if(!dStr.includes('Z') && !dStr.includes('T')) dStr = dStr.replace(' ', 'T') + 'Z';
                placedDateObj = new Date(dStr);
            } else {
                placedDateObj = new Date(firstCreated);
            }
        }
        else if(b.items[0]?.booking_date) {
            placedDateObj = new Date(b.items[0].booking_date);
        }
        
        if (isNaN(placedDateObj.getTime())) placedDateObj = new Date();
        const placedDateStr = placedDateObj.toLocaleString('en-US', {month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit'});

        const appliedCouponCode = (b.items.find(i => i.applied_coupon)?.applied_coupon || '').trim();

        // Check if a discount was detected (either via applied_coupon or price difference from catalog standard)
        const CATALOG_STANDARD_PRICES = {
            'rc flying sim': 354,
            'race sim beginner': 354,
            'race sim jr.': 472,
            'race sim gt': 590,
            'race sim f1': 708,
            'flight sim pro (airbus edition)': 1770,
            'flight sim pro (boeing edition)': 1770,
            'play station ps5 - station one': 472,
            'play station ps5 - station two': 472,
            'race sim jr & play station ps5': 708
        };

        let calculatedCatalogTotal = 0;
        let hasMatchedCatalog = false;
        b.items.forEach(it => {
            const rawName = (it.item_name || '').toLowerCase().trim();
            const matchedKey = Object.keys(CATALOG_STANDARD_PRICES).find(k => rawName.includes(k) || k.includes(rawName));
            if (matchedKey) {
                hasMatchedCatalog = true;
                const players = parseInt(it.players, 10) || 1;
                calculatedCatalogTotal += (CATALOG_STANDARD_PRICES[matchedKey] * (players > 1 ? 1.5 : 1));
            }
        });

        let actualTotalPaid = 0;
        b.items.forEach(it => {
            const rawName = (it.item_name || '').toLowerCase().trim();
            const itemPriceGross = parseFloat(it.price) || 0;
            let actualItemBase = (itemPriceGross / 1.18);
            actualTotalPaid += (actualItemBase * 1.18);
        });
        const orderAmountDue = b.items.reduce((sum, it) => sum + (parseFloat(it.amount_due) || 0), 0);
        const isDiscountedByPrice = hasMatchedCatalog && actualTotalPaid > 0 && actualTotalPaid < (calculatedCatalogTotal - 20);

        let vipCouponBadgeHtml = '';
        if (appliedCouponCode) {
            vipCouponBadgeHtml = `
                <div style="margin-top: 4px;">
                    <span style="display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: 6px; font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; background: #fef3c7; color: #451a03; border: 1px solid #fcd34d; box-shadow: 0 1px 2px rgba(0,0,0,0.05);" title="VIP Band Offer Coupon: ${escapeHtml(appliedCouponCode)}">
                        ⭐ VIP BAND: ${escapeHtml(appliedCouponCode)}
                    </span>
                </div>
            `;
        } else if (isDiscountedByPrice) {
            vipCouponBadgeHtml = `
                <div style="margin-top: 4px;">
                    <span style="display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: 6px; font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; background: #fef3c7; color: #451a03; border: 1px solid #fcd34d; box-shadow: 0 1px 2px rgba(0,0,0,0.05);" title="Promotional Discount Applied: Standard ₹${calculatedCatalogTotal.toFixed(0)} reduced to ₹${actualTotalPaid.toFixed(0)}">
                        ⭐ VIP BAND: DISCOUNTED
                    </span>
                </div>
            `;
        }

        tr.innerHTML = `
            <td>
                <input type="checkbox" class="row-checkbox" value="${b.order_id}" onclick="toggleBookingSelection(event, '${b.order_id}')">
            </td>
            <td style="font-weight: 500; font-size: 0.85rem; color: var(--muted); white-space: nowrap;">
                <div>#${String(b.order_id || '').replace(/^#+/, '')}</div>
                ${(() => {
                    const isDz = String(b.tags || '').includes('District Zomato') || String(b.payment_ref || '').toUpperCase().startsWith('DISTRICT ZOMATO:') || (b.items || []).some(it => String(it.tags || '').includes('District Zomato') || String(it.payment_ref || '').toUpperCase().startsWith('DISTRICT ZOMATO:'));
                    if (!isDz) return '';
                    const refStr = String(b.payment_ref || (b.items || []).map(it => it.payment_ref || '').find(r => r.toUpperCase().startsWith('DISTRICT ZOMATO:')) || '');
                    const dzCode = refStr.includes(':') ? refStr.split(':')[1].trim() : '';
                    const isWaiting = String(b.tags || '').includes('Waiting List') || (b.items || []).some(it => String(it.tags || '').includes('Waiting List'));
                    const isReconciled = String(b.tags || '').includes('[Reconciled]') || (b.items || []).some(it => String(it.tags || '').includes('[Reconciled]'));
                    return `
                        <div style="margin-top: 4px; display: flex; flex-direction: column; gap: 3px; align-items: flex-start;">
                            <span style="display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 9999px; font-size: 10px; font-weight: 800; letter-spacing: 0.5px; background: #f3e8ff; color: #6b21a8; border: 1px solid #d8b4fe;">DISTRICT ZOMATO</span>
                            ${dzCode ? `<span style="display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 9999px; font-size: 10px; font-weight: 800; font-family: monospace; background: #f3e8ff; color: #6b21a8; border: 1px solid #d8b4fe;">${escapeHtml(dzCode)}</span>` : ''}
                            ${isWaiting ? `<span style="display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 9999px; font-size: 10px; font-weight: 800; background: #fef3c7; color: #b45309; border: 1px solid #fcd34d;">⏳ WAITING LIST</span>` : ''}
                            ${isReconciled ? `<span style="display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 9999px; font-size: 10px; font-weight: 800; background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0;">✓ RECONCILED</span>` : ''}
                        </div>
                    `;
                })()}
                ${(() => {
                    const maxReschedule = Math.max(0, ...b.items.map(it => parseInt(it.reschedule_count, 10) || 0));
                    if (maxReschedule > 0) {
                        return `
                            <div style="margin-top: 4px;">
                                <span style="display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: 6px; font-size: 10px; font-weight: 800; background: rgba(59,130,246,0.12); color: #60a5fa; border: 1px solid rgba(59,130,246,0.35);" title="Order was rescheduled ${maxReschedule} time${maxReschedule > 1 ? 's' : ''}">
                                    🔄 Rescheduled (${maxReschedule}x)
                                </span>
                            </div>
                        `;
                    }
                    return '';
                })()}
                ${vipCouponBadgeHtml}
            </td>
            <td style="color: var(--muted); font-size: 0.85rem;">${placedDateStr}</td>
            <td>
                <div style="font-weight: 500; font-size: 0.85rem; color: var(--muted);">${b.name}</div>
            </td>
            <td>
                <span class="badge ${getBadgeClass(paymentBadge)}" style="margin-left:0; padding: 0.2rem 0.6rem; font-size: 0.75rem;">${paymentBadge.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}</span>
            </td>
            <td>
                <span class="badge ${getBadgeClass(fulfillBadge)}" style="margin-left:0; padding: 0.2rem 0.6rem; font-size: 0.75rem;">${fulfillBadge.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}</span>
            </td>
            <td style="color: var(--muted); font-size: 0.85rem;">
                ${isDiscountedByPrice ? `
                    <div>
                        <span style="font-weight: 700; color: #fff;">₹${actualTotalPaid.toFixed(2)}</span>
                        <div style="font-size: 0.72rem; color: #4ade80; display: flex; align-items: center; gap: 4px; margin-top: 2px;">
                            <del style="color: rgba(255,255,255,0.4);">₹${calculatedCatalogTotal.toFixed(0)}</del>
                            <span>(-₹${(calculatedCatalogTotal - actualTotalPaid).toFixed(0)})</span>
                        </div>
                    </div>
                ` : `₹${actualTotalPaid.toFixed(2)}`}
                ${orderAmountDue > 0.01 ? `<div style="margin-top: 3px;"><span style="display: inline-block; font-size: 0.68rem; font-weight: 800; color: #ef4444; background: rgba(239,68,68,0.12); border: 1px solid rgba(239,68,68,0.35); padding: 1px 6px; border-radius: 4px;">Due: ₹${orderAmountDue.toFixed(2)}</span></div>` : ''}
            </td>
            <td style="color: #60a5fa; font-size: 0.85rem;">
                ${b.items.length} 
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-left: 2px; vertical-align: middle;">
                    <polyline points="6 9 12 15 18 9"></polyline>
                </svg>
            </td>
            <td></td>
            <td style="width: 60px;"></td>
        `;
        tbody.appendChild(tr);
    });
}

function updateAnalyticsSummary(bookings) {
    const filterEl = document.getElementById('analyticsTimeFilter');
    const filterValue = filterEl ? filterEl.value : '30';
    
    const now = new Date();
    let currentSales = 0, currentOrders = 0;
    let prevSales = 0, prevOrders = 0;

    const days = filterValue === 'all' ? 'all' : parseInt(filterValue, 10);
    const msInDay = 24 * 60 * 60 * 1000;
    const currentPeriodStart = days === 'all' ? new Date(0) : new Date(now.getTime() - (days * msInDay));
    const prevPeriodStart = days === 'all' ? new Date(0) : new Date(now.getTime() - (days * 2 * msInDay));

    // Group bookings by baseOrderId so we count actual orders and their total prices
    const orderMap = new Map();
    bookings.forEach(b => {
        let baseId = b.order_id || '';
        const parts = baseId.split('_');
        if ((parts[1] === 'SP' || parts[1] === 'FZ') && parts.length >= 4) {
            baseId = parts.slice(0, 3).join('_');
        } else if (parts.length >= 4 && !baseId.startsWith('PAYDUE_FZ_') && !baseId.startsWith('PAID_FZ_')) {
            baseId = parts.slice(0, 3).join('_');
        }
        if (!orderMap.has(baseId)) {
            orderMap.set(baseId, {
                order_id: baseId,
                status: b.status,
                created_at: b.created_at,
                booking_date: b.booking_date,
                total_price: 0
            });
        }
        orderMap.get(baseId).total_price += (parseFloat(b.price) || 0);
    });

    orderMap.forEach(order => {
        if (order.status === 'CANCELLED' || order.status === 'REFUNDED') return;
        
        let dateStr = order.created_at || order.booking_date || '';
        if (dateStr.includes(' ')) {
            dateStr = dateStr.replace(' ', 'T');
        }
        const d = new Date(dateStr);
        
        if (!d || isNaN(d.getTime())) return;
        
        if (d >= currentPeriodStart) {
            currentOrders++;
            currentSales += order.total_price;
        } else if (days !== 'all' && d >= prevPeriodStart && d < currentPeriodStart) {
            prevOrders++;
            prevSales += order.total_price;
        }
    });

    const currentAov = currentOrders > 0 ? (currentSales / currentOrders) : 0;
    const prevAov = prevOrders > 0 ? (prevSales / prevOrders) : 0;

    const calcTrend = (curr, prev) => {
        if (prev === 0 && curr > 0) return { val: 100, dir: 'up' };
        if (prev === 0 && curr === 0) return { val: 0, dir: 'up' };
        const diff = ((curr - prev) / prev) * 100;
        return { val: Math.abs(Math.round(diff)), dir: diff >= 0 ? 'up' : 'down' };
    };

    const salesTrend = calcTrend(currentSales, prevSales);
    const ordersTrend = calcTrend(currentOrders, prevOrders);
    const aovTrend = calcTrend(currentAov, prevAov);

    const updateDOM = (idPrefix, valFormatted, trend) => {
        const valEl = document.getElementById(`as-${idPrefix}`);
        const trendEl = document.getElementById(`as-${idPrefix}-trend`);
        if (valEl) valEl.textContent = valFormatted;
        if (trendEl) {
            trendEl.innerHTML = `${trend.dir === 'up' ? '↗' : '↘'} ${trend.val}%`;
            trendEl.style.color = trend.dir === 'up' ? '#10B981' : '#EF4444';
        }
    };

    updateDOM('sales', `₹${currentSales.toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`, salesTrend);
    updateDOM('orders', currentOrders.toLocaleString('en-IN'), ordersTrend);
    updateDOM('aov', `₹${currentAov.toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`, aovTrend);

}

let _masterTapCount = 0;
let _masterTapTimer = null;
window.handleSecretMasterTap = function() {
    _masterTapCount++;
    clearTimeout(_masterTapTimer);
    if (_masterTapCount >= 5) {
        _masterTapCount = 0;
        window._masterDeleteUnlocked = !window._masterDeleteUnlocked;
        alert(window._masterDeleteUnlocked ? '🔓 Master Delete unlocked for this session.' : '🔒 Master Delete locked.');
        return;
    }
    _masterTapTimer = setTimeout(() => { _masterTapCount = 0; }, 2500);
};

window.deleteBookingRow = async function(orderId) {
    if (!confirm(`Are you sure you want to permanently delete Order #${orderId}? This cannot be undone.`)) return;
    try {
        const headers = window._masterDeleteUnlocked ? { 'x-master-delete-key': 'HAVOC_LOGO_5X_UNLOCK' } : {};
        const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}`, { method: 'DELETE', headers });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success !== false) {
            alert(data.message || 'Booking deleted successfully.');
            // Optimistically remove from window.allBookings
            if (Array.isArray(window.allBookings)) {
                const cleanTarget = String(orderId || '').replace(/^#+/, '');
                window.allBookings = window.allBookings.filter(b => {
                    const bId = String(b.order_id || '').replace(/^#+/, '');
                    return bId !== cleanTarget && !bId.startsWith(cleanTarget);
                });
            }
            closeOrderDetails();
            await loadBookings();
        } else {
            alert(data.error || 'Failed to delete booking');
        }
    } catch (err) {
        console.error(err);
        alert('Server error: ' + err.message);
    }
}

window.markAttended = async function(orderId) {
    if (!confirm('Mark this customer as attended?')) return;
    try {
        const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/attend`, { method: 'PUT' });
        if (res.ok) {
            loadBookings();
        } else {
            alert('Failed to update status');
        }
    } catch (err) {
        console.error(err);
        alert('Server error');
    }
}

window.toggleStatusDropdown = (orderId, event) => {
    event.stopPropagation();
    // Close all other open dropdowns first
    document.querySelectorAll('.custom-dropdown-menu.open').forEach(menu => {
        if (menu.id !== `menu-${orderId}`) menu.classList.remove('open');
    });
    const menu = document.getElementById(`menu-${orderId}`);
    if (menu) menu.classList.toggle('open');
};

// Close dropdowns when clicking outside
document.addEventListener('click', () => {
    document.querySelectorAll('.custom-dropdown-menu.open').forEach(m => m.classList.remove('open'));
});

window.updateBookingStatus = async (orderId, newStatus) => {
    if (!newStatus) return;
    // Close dropdown immediately
    const menu = document.getElementById(`menu-${orderId}`);
    if (menu) menu.classList.remove('open');
    
    const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: newStatus })
    });
    if (res.ok) {
        loadBookings();
    } else {
        const data = await res.json();
        alert(data.error || 'Failed to update status');
    }
};

window.closeOrderDetails = () => {
    const view = document.getElementById('order-details-view');
    if (view) {
        view.classList.remove('active');
        view.style.display = 'none';
        view.innerHTML = '';
    }
    const tab = document.getElementById('tab-bookings');
    if (tab) tab.style.display = '';
};

window.openOrderDetails = (baseOrderId) => {
    try {
        const view = document.getElementById('order-details-view');
        const tab = document.getElementById('tab-bookings');
        if (!view) {
            console.error('order-details-view element not found in DOM');
            return;
        }

        const items = (window.allBookings || []).filter(b => {
            let base = b.order_id || '';
            const parts = base.split('_');
            if ((parts[1] === 'SP' || parts[1] === 'FZ') && parts.length >= 4) {
                base = parts.slice(0, 3).join('_');
            } else if (parts.length >= 4 && !base.startsWith('PAYDUE_FZ_') && !base.startsWith('PAID_FZ_')) {
                base = parts.slice(0, 3).join('_');
            }
            return base === baseOrderId;
        });

        if (!items.length) {
            console.warn('No items found for order:', baseOrderId);
            return;
        }

        const order = items[0];

        const itemStatuses = items.map(i => (i.status || '').toUpperCase());
        const hasAttended = itemStatuses.some(s => s === 'ATTENDED');
        const hasNoShow = itemStatuses.some(s => s === 'NO_SHOW');
        const isPayDueOrder = String(order.order_id || '').startsWith('PAYDUE_') || Boolean(items.some(i => i.payment_ref === 'PAYDUE' || String(i.order_id || '').startsWith('PAYDUE_')));
        const isPaidOrderPrefix = String(order.order_id || '').startsWith('PAID_');
        const hasRefunded = itemStatuses.some(s => s === 'REFUNDED');
        const hasPaid = (!isPayDueOrder && itemStatuses.some(s => s === 'PAID' || s === 'SUCCESS')) || isPaidOrderPrefix;
        const hasPending = itemStatuses.some(s => s === 'PENDING') || isPayDueOrder;
        const allCancelled = itemStatuses.length > 0 && itemStatuses.every(s => s === 'CANCELLED' || s === 'REFUNDED' || s === 'FAILED');

        let paymentBadge = 'PAID';
        let fulfillBadge = 'UNFULFILLED';

        // Payment status determination:
        // Cancelled bookings must preserve their payment status (PAID stays PAID, UNPAID stays UNPAID).
        // Only if refunded is it marked REFUNDED.
        const hasItemAmountDue = items.some(i => (parseFloat(i.amount_due) || 0) > 0.01);
        if (hasRefunded) {
            paymentBadge = 'REFUNDED';
        } else if (hasItemAmountDue) {
            paymentBadge = 'BALANCE DUE';
        } else if (hasPaid || hasAttended) {
            paymentBadge = 'PAID';
        } else if (hasPending || isPayDueOrder) {
            paymentBadge = 'UNPAID';
        } else {
            paymentBadge = 'PAID';
        }

        // Fulfillment status determination:
        if (allCancelled) {
            fulfillBadge = 'CANCELED';
        } else if (hasAttended) {
            fulfillBadge = 'FULFILLED';
        } else if (hasNoShow) {
            fulfillBadge = 'NO SHOW';
        } else {
            fulfillBadge = 'UNFULFILLED';
        }

        const getBadgeClass = (text) => {
            if (text === 'PAID') return 'badge-paid';
            if (text === 'UNPAID') return 'badge-pending';
            if (text === 'FULFILLED') return 'badge-attended';
            if (text === 'NO SHOW' || text === 'NO_SHOW') return 'badge-noshow';
            if (text === 'UNFULFILLED') return 'badge-pending';
            if (text === 'REFUNDED') return 'badge-refunded';
            if (text === 'CANCELED' || text === 'CANCELLED') return 'badge-cancelled';
            return 'badge-pending';
        };

        // Catalog standard tariff dictionary (Standard base price before 18% GST)
        const CATALOG_STANDARD_BASE_PRICES = {
            'rc flying sim': 300,
            'race sim beginner': 300,
            'race sim jr.': 400,
            'race sim gt': 500,
            'race sim f1': 600,
            'flight sim pro (airbus edition)': 1500,
            'flight sim pro (boeing edition)': 1500,
            'play station ps5 - station one': 400,
            'play station ps5 - station two': 400,
            'race sim jr & play station ps5': 600
        };

        const isPending = paymentBadge === 'UNPAID';
        
        // Fallback date
        let placedDateObj = new Date();
        const rawCreated = order.created_at || order.booking_date;
        if (rawCreated) {
            if (rawCreated instanceof Date) {
                placedDateObj = rawCreated;
            } else if (typeof rawCreated === 'string') {
                let dStr = rawCreated;
                if (!dStr.includes('Z') && !dStr.includes('T')) dStr = dStr.replace(' ', 'T') + 'Z';
                placedDateObj = new Date(dStr);
            } else {
                placedDateObj = new Date(rawCreated);
            }
        }
        if (isNaN(placedDateObj.getTime())) placedDateObj = new Date();
        const placedDateStr = placedDateObj.toLocaleString('en-US', {month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit'});
        
        let catalogBaseSum = 0;
        let actualItemsSum = 0;
        let itemsHtml = '';
        items.forEach(item => {
            const rawName = (item.item_name || '').toLowerCase().trim();
            const matchedKey = Object.keys(CATALOG_STANDARD_BASE_PRICES).find(k => rawName.includes(k) || k.includes(rawName));
            const players = parseInt(item.players, 10) || 1;
            
            // Standard catalog base rate before tax (e.g. ₹500 for Race Sim GT, ₹400 for PS5)
            const standardBase = matchedKey ? (CATALOG_STANDARD_BASE_PRICES[matchedKey] * (players > 1 ? 1.5 : 1)) : null;
            
            // Actual recorded gross price and base before tax for this item
            const itemPriceGross = parseFloat(item.price) || 0;
            let actualItemBase = (itemPriceGross / 1.18);

            actualItemsSum += (actualItemBase * 1.18);

            // Display standard catalog base rate if known, or fallback to stored base
            const catalogBase = standardBase || actualItemBase;
            catalogBaseSum += catalogBase;

            const displayBaseCost = catalogBase.toFixed(2);
            const actualPaidBaseFormatted = actualItemBase.toFixed(2);
            const isDiscounted = standardBase && (actualItemBase < (standardBase - 5));
            
            // Resolve slot wristband color badge (only if a color was explicitly configured for this slot)
            let slotColorBadgeHtml = '';
            if (item.booking_time && typeof getSlotWristbandColor === 'function' && typeof getWristbandBadgeStyle === 'function') {
                const colorInfo = getSlotWristbandColor(item.booking_time);
                if (colorInfo && colorInfo.hex) {
                    const badgeStyle = getWristbandBadgeStyle(colorInfo.hex);
                    slotColorBadgeHtml = `
                        <span style="display: inline-flex; align-items: center; gap: 5px; padding: 2px 7px; border-radius: 12px; font-weight: 700; font-size: 0.68rem; background: ${badgeStyle.backgroundColor}; border: 1px solid ${badgeStyle.borderColor}; color: ${badgeStyle.color}; margin-left: 6px;">
                            <span style="width: 7px; height: 7px; border-radius: 50%; background: ${colorInfo.hex};"></span>
                            <span>${escapeHtml(colorInfo.name)} Band</span>
                        </span>
                    `;
                }
            }

            // Wristband assignment pill
            const currentBand = (item.wristband_number || '').trim();
            const bandAssignHtml = `
                <div id="od-band-container-${item.id}" style="display: inline-flex; align-items: center; margin-top: 0.35rem;">
                    ${currentBand ? `
                        <span style="display: inline-flex; align-items: center; gap: 6px; background: rgba(229,184,105,0.12); border: 1px solid rgba(229,184,105,0.35); color: var(--gold); padding: 2px 8px; border-radius: 20px; font-size: 0.75rem; font-weight: 700;">
                            <span style="opacity: 0.8;">🏷️ Band:</span>
                            <strong style="color: #fff; font-family: monospace;">${escapeHtml(currentBand)}</strong>
                            <button type="button" onclick="startEditItemWristband(${item.id}, '${escapeHtml(currentBand)}', '${baseOrderId}')" style="background: none; border: none; color: var(--gold); cursor: pointer; padding: 0 2px; font-size: 0.75rem;" title="Edit Band #">✎</button>
                        </span>
                    ` : `
                        <button type="button" onclick="startEditItemWristband(${item.id}, '', '${baseOrderId}')" style="display: inline-flex; align-items: center; gap: 4px; background: rgba(59,130,246,0.12); border: 1px dashed rgba(59,130,246,0.35); color: #60a5fa; padding: 2px 8px; border-radius: 20px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">
                            <span>+ Assign Band #</span>
                        </button>
                    `}
                </div>
            `;

            itemsHtml += `
                <div class="od-item-row">
                    <div style="display: flex; gap: 1rem;">
                        <div>
                            <div style="font-weight: 600; display:flex; align-items:center; gap:0.5rem; flex-wrap: wrap;">
                                ${item.item_name || 'Simulator'}
                                ${Number(item.players) === 2 ? `<span style="background:rgba(229,184,105,0.15); color:var(--gold); border:1px solid rgba(229,184,105,0.35); font-size:0.65rem; padding:0.15rem 0.5rem; border-radius:12px; font-weight:600; display:inline-flex; align-items:center; gap:3px;">👥 2 Players (Combo)</span>` : ''}
                                <span class="od-badge ${getBadgeClass(paymentBadge)}" style="font-size: 0.6rem; padding: 0.1rem 0.4rem; margin-left: 0;">${paymentBadge}</span>
                                <span class="od-badge ${getBadgeClass(fulfillBadge)}" style="font-size: 0.6rem; padding: 0.1rem 0.4rem; margin-left: 0;">${fulfillBadge}</span>
                            </div>
                            ${item.player_two_name ? `<div style="font-size: 0.8rem; color: #aaa; margin-top: 0.2rem;">Co-Player (P2): <strong style="color:#fff;">${item.player_two_name}</strong></div>` : ''}
                            <div style="font-size: 0.8rem; color: var(--muted); margin-top: 0.3rem; display: flex; align-items: center; gap: 8px;">
                                <span>Select Date: <strong style="color: #fff;">${item.booking_date || '-'}</strong></span>
                                ${(parseInt(item.reschedule_count, 10) > 0) ? `
                                    <span style="background: rgba(59,130,246,0.15); color: #60a5fa; border: 1px solid rgba(59,130,246,0.35); font-size: 0.65rem; font-weight: 800; padding: 1px 6px; border-radius: 4px;">
                                        🔄 Rescheduled ${item.reschedule_count}x
                                    </span>
                                ` : ''}
                            </div>
                            <div style="font-size: 0.8rem; color: var(--muted); display: flex; align-items: center; flex-wrap: wrap;">
                                <span>Select Time Slot: <strong style="color: #fff;">${item.booking_time || '-'}</strong></span>
                                ${(() => {
                                    const origMatch = String(item.tags || '').match(/\[Orig Slot:\s*([^\]]+)\]/i);
                                    if (!origMatch) return '';
                                    return `<span style="display:inline-flex;align-items:center;gap:4px;margin-top:4px;padding:2px 8px;border-radius:6px;font-size:0.75rem;font-weight:700;background:#fef3c7;color:#92400e;border:1px solid #fcd34d;">🕒 Original District Slot: ${escapeHtml(origMatch[1].trim())}</span>`;
                                })()}
                                ${slotColorBadgeHtml}
                                ${(() => {
                                    const isW = String(item.tags || '').includes('Waiting List') || String(item.booking_time || '').includes('Waiting List');
                                    if (!isW) return '';
                                    return `<button type="button" onclick="approveWaitingBooking('${escapeHtml(item.order_id)}')" style="margin-top:6px;padding:0.4rem 0.85rem;border-radius:8px;border:1px solid #059669;background:#059669;color:#fff;font-size:0.8rem;font-weight:700;cursor:pointer;">✓ Approve Booking</button>`;
                                })()}
                            </div>
                            ${bandAssignHtml}
                            ${item.instructor_name ? `<div style="font-size: 0.8rem; color: var(--gold); margin-top: 0.3rem; font-weight: 500;">Assigned Instructor: ${item.instructor_name}</div>` : ''}
                        </div>
                    </div>
                    <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 8px;">
                        <div style="display: flex; gap: 1.5rem; align-items: center;">
                            <span style="color: var(--muted); text-align: right;">
                                ${isDiscounted ? `<del style="color: #94a3b8; font-size: 0.85em; margin-right: 4px;">₹${displayBaseCost}</del><span style="color: #4ade80; font-weight: 600;">₹${actualPaidBaseFormatted}</span>` : `₹${displayBaseCost}`}
                            </span>
                            <span style="color: var(--muted);">X 1</span>
                            <span style="font-weight: 600;">
                                ${isDiscounted ? `₹${actualPaidBaseFormatted}` : `₹${displayBaseCost}`}
                            </span>
                        </div>
                        ${isDiscounted ? `
                            <span style="font-size: 0.7rem; color: #4ade80; background: rgba(34,197,94,0.1); border: 1px solid rgba(34,197,94,0.25); border-radius: 4px; padding: 1px 6px; font-weight: 600;">
                                Catalog: ₹${displayBaseCost} (Promo applied)
                            </span>
                        ` : ''}
                        <div style="display: flex; gap: 6px; flex-wrap: wrap; position: relative;">
                            <button type="button" onclick="const m=this.nextElementSibling; m.style.display = m.style.display==='block'?'none':'block';" title="Reschedule options" style="background: rgba(59,130,246,0.12); border: 1px solid rgba(59,130,246,0.35); color: #60a5fa; font-size: 0.72rem; font-weight: 700; padding: 4px 10px; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;">
                                <span>📅</span> Reschedule ▾
                            </button>
                            <div style="display:none;position:absolute;right:0;top:100%;margin-top:4px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;box-shadow:0 10px 25px rgba(15,23,42,0.15);z-index:50;min-width:175px;overflow:hidden;">
                                <button type="button" onclick="this.parentElement.style.display='none'; openEditBookingModal(${item.id})" style="display:block;width:100%;text-align:left;padding:8px 12px;border:none;background:#fff;color:#0f172a;font-size:0.8rem;font-weight:600;cursor:pointer;border-bottom:1px solid #f1f5f9;">✏️ Reschedule Now</button>
                                <button type="button" onclick="this.parentElement.style.display='none'; openRescheduleLinkModal('${escapeHtml(item.order_id)}')" style="display:block;width:100%;text-align:left;padding:8px 12px;border:none;background:#fff;color:#e11d24;font-size:0.8rem;font-weight:600;cursor:pointer;">🔗 Send Reschedule Link</button>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        });

        const duoItem = items.find(i => i.player_two_name);

        const isSuperAdmin = window._isSuperAdmin || (window._currentUser && (window._currentUser.username === 'admin' || window._currentUser.role === 'super_admin'));
        const userPerms = window._userPerms || [];
        const hasAllPerms = isSuperAdmin || (window._currentUser && window._currentUser.permissions === 'all');
        const canEdit = hasAllPerms || userPerms.includes('edit_orders');
        const canDelete = hasAllPerms || userPerms.includes('delete_orders');
        const canRefund = hasAllPerms || userPerms.includes('refunds');

        // Unified financial calculation derived directly from line items
        const totalAmount = actualItemsSum;
        const rawTotalAmount = actualItemsSum;
        const totalBaseCost = rawTotalAmount / 1.18;
        const totalTax = rawTotalAmount - totalBaseCost;
        const hasCatalogDiscount = catalogBaseSum > (totalBaseCost + 5);
        const discountAmount = hasCatalogDiscount ? (catalogBaseSum - totalBaseCost) : 0;

        const catalogBaseFormatted = catalogBaseSum.toFixed(2);
        const baseCostFormatted = totalBaseCost.toFixed(2);
        const discountFormatted = discountAmount.toFixed(2);
        const taxFormatted = totalTax.toFixed(2);
        const priceFormatted = rawTotalAmount.toFixed(2);

        const extraAmountDue = items.reduce((sum, i) => sum + (parseFloat(i.amount_due) || 0), 0);
        const displayAmountDue = isPending ? rawTotalAmount : extraAmountDue;

        let recordedPaidSum = 0;
        let hasRecordedTxns = false;
        const seenPaidTxns = new Set();
        items.forEach(it => {
            if (it.payment_transactions) {
                try {
                    const parsed = JSON.parse(it.payment_transactions);
                    if (Array.isArray(parsed)) {
                        parsed.forEach(t => {
                            if (t && t.txn_id && !seenPaidTxns.has(t.txn_id)) {
                                seenPaidTxns.add(t.txn_id);
                                const amt = parseFloat(t.amount);
                                if (!isNaN(amt) && amt > 0) {
                                    recordedPaidSum += amt;
                                    hasRecordedTxns = true;
                                }
                            }
                        });
                    }
                } catch (e) {}
            }
        });

        const alreadyPaidAmount = isPending ? 0 : (hasRecordedTxns ? recordedPaidSum : Math.max(0, rawTotalAmount - extraAmountDue));

        let moreActionsMenuHtml = '';
        if (canEdit) {
            moreActionsMenuHtml += `
                <div class="custom-dropdown-item" onclick="markOrderAsFulfilled('${baseOrderId}')">✓ Mark as fulfilled</div>
                <div class="custom-dropdown-item" onclick="markOrderAsUnfulfilled('${baseOrderId}')">✗ Mark as unfulfilled</div>
                <div class="custom-dropdown-item" style="color: #f87171;" onclick="markOrderAsNoShow('${baseOrderId}')">🚫 Mark as No Show</div>
                <div class="custom-dropdown-item" onclick="cancelOrder('${baseOrderId}')">✗ Cancel order</div>
                <div class="custom-dropdown-item" style="color: #f59e0b;" onclick="markOrderAsRefunded('${baseOrderId}')">↩️ Mark as Refunded</div>
                <div class="custom-dropdown-item" style="color: #60a5fa;" onclick="if(items.length) openEditBookingModal(items[0].id)">📅 Edit date / reschedule</div>
                <div class="custom-dropdown-item" style="color: #38bdf8;" onclick="sendAdvanceReminderOrder('${baseOrderId}')">🔔 Send advance reminder (WhatsApp)</div>
            `;
        }
        if (canDelete) {
            moreActionsMenuHtml += `
                <div class="custom-dropdown-item" style="color: #ef4444; border-top: 1px solid rgba(255,255,255,0.08);" onclick="deleteBookingRow('${baseOrderId}')">🗑 Delete order permanently</div>
            `;
        }
        if (canRefund && paymentBadge !== 'REFUNDED' && (paymentBadge === 'PAID' || fulfillBadge === 'ATTENDED')) {
            moreActionsMenuHtml += `
                <div class="custom-dropdown-item" style="color: #ef4444; border-top: 1px solid rgba(255,255,255,0.08);" onclick="refundOrder('${baseOrderId}', '${priceFormatted}')">💸 Refund Payment (ICICI)</div>
            `;
        }

        const moreActionsBtnHtml = moreActionsMenuHtml.trim() ? `
            <div class="custom-dropdown">
                <button class="btn-secondary" onclick="togglePaymentDropdown('${baseOrderId}', 'more', event)">More Actions ˅</button>
                <div class="custom-dropdown-menu" id="pay-menu-more-${baseOrderId}" style="right:0; left:auto; min-width: 240px;">
                    ${moreActionsMenuHtml}
                </div>
            </div>
        ` : '';

        const collectPaymentBtnHtml = canEdit ? `
            <div class="custom-dropdown">
                <button class="btn-blue" onclick="togglePaymentDropdown('${baseOrderId}', 'header', event)">Collect Payment ˅</button>
                <div class="custom-dropdown-menu" id="pay-menu-header-${baseOrderId}" style="right:0; left:auto; min-width: 200px;">
                    <div class="custom-dropdown-item" onclick="markOrderAsPaid('${baseOrderId}')">✓ Mark as paid</div>
                    <div class="custom-dropdown-item" onclick="markOrderAsUnpaid('${baseOrderId}')">✗ Mark as unpaid</div>
                </div>
            </div>
        ` : '';

        const appliedCouponCode = (items.find(i => i.applied_coupon)?.applied_coupon || '').trim();

        // Calculate standard catalog price vs actual paid
        const CATALOG_STANDARD_PRICES_OD = {
            'rc flying sim': 354,
            'race sim beginner': 354,
            'race sim jr.': 472,
            'race sim gt': 590,
            'race sim f1': 708,
            'flight sim pro (airbus edition)': 1770,
            'flight sim pro (boeing edition)': 1770,
            'play station ps5 - station one': 472,
            'play station ps5 - station two': 472,
            'race sim jr & play station ps5': 708
        };
        let odCatalogTotal = 0;
        let odHasMatched = false;
        items.forEach(it => {
            const rawName = (it.item_name || '').toLowerCase().trim();
            const matchedKey = Object.keys(CATALOG_STANDARD_PRICES_OD).find(k => rawName.includes(k) || k.includes(rawName));
            if (matchedKey) {
                odHasMatched = true;
                const players = parseInt(it.players, 10) || 1;
                odCatalogTotal += (CATALOG_STANDARD_PRICES_OD[matchedKey] * (players > 1 ? 1.5 : 1));
            }
        });
        const odActualPaid = totalAmount;
        const odIsDiscounted = odHasMatched && odActualPaid > 0 && odActualPaid < (odCatalogTotal - 20);

        let vipCouponBannerHtml = '';
        if (appliedCouponCode) {
            vipCouponBannerHtml = `
                <div style="border: 2px solid #fbbf24; background: linear-gradient(90deg, rgba(251,191,36,0.15), rgba(254,243,199,0.1), rgba(255,255,255,0.03)); border-radius: 12px; padding: 1rem 1.25rem; margin-bottom: 1.25rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
                    <div>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span style="font-size: 1.2rem;">⭐</span>
                            <span style="font-size: 0.8rem; font-weight: 900; text-transform: uppercase; letter-spacing: 0.8px; color: #fef08a;">
                                VIP Offer Wristband / Discount Pass Activated
                            </span>
                        </div>
                        <div style="font-size: 0.82rem; color: #fde68a; margin-top: 4px;">
                            Customer redeemed promotional pass code: <strong style="font-family: monospace; font-size: 0.95rem; background: #fef3c7; color: #451a03; border: 1px solid #fcd34d; padding: 2px 8px; border-radius: 5px; margin-left: 4px;">${escapeHtml(appliedCouponCode)}</strong>
                        </div>
                    </div>
                    <div>
                        <span style="background: #fef3c7; color: #451a03; border: 1px solid #fcd34d; padding: 4px 10px; border-radius: 8px; font-size: 0.75rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px;">
                            ⭐ VIP Band Guest
                        </span>
                    </div>
                </div>
            `;
        } else if (odIsDiscounted) {
            vipCouponBannerHtml = `
                <div style="border: 2px solid #fbbf24; background: linear-gradient(90deg, rgba(251,191,36,0.15), rgba(254,243,199,0.1), rgba(255,255,255,0.03)); border-radius: 12px; padding: 1rem 1.25rem; margin-bottom: 1.25rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
                    <div>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span style="font-size: 1.2rem;">⭐</span>
                            <span style="font-size: 0.8rem; font-weight: 900; text-transform: uppercase; letter-spacing: 0.8px; color: #fef08a;">
                                VIP Promotional Offer / Discount Applied
                            </span>
                        </div>
                        <div style="font-size: 0.82rem; color: #fde68a; margin-top: 4px;">
                            Standard Tariff: <del style="color: rgba(255,255,255,0.6);">₹${odCatalogTotal.toFixed(2)}</del> &bull; Discounted to: <strong style="color: #fff;">₹${odActualPaid.toFixed(2)}</strong> <span style="color: #4ade80; font-weight: 700;">(-₹${(odCatalogTotal - odActualPaid).toFixed(2)} Savings)</span>
                        </div>
                    </div>
                    <div>
                        <span style="background: #fef3c7; color: #451a03; border: 1px solid #fcd34d; padding: 4px 10px; border-radius: 8px; font-size: 0.75rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px;">
                            ⭐ VIP Discounted Order
                        </span>
                    </div>
                </div>
            `;
        }

        const cleanOrderId = String(baseOrderId || '').replace(/^#+/, '');

        view.innerHTML = `
    <div class="od-breadcrumb" onclick="closeOrderDetails()" style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
        <span style="color: #60a5fa; font-weight: 500;">← Back to Bookings</span>
        <span style="color: var(--muted);">/ Order #${cleanOrderId}</span>
    </div>
    <div class="od-header">
        <div class="od-title-area">
            <h2 onclick="handleSecretMasterTap()" style="cursor:default;user-select:none;">Order #${cleanOrderId}</h2>
            ${(() => {
                const isRec = (order.items || []).some(it => String(it.tags || '').includes('[Reconciled]'));
                if (isRec) return `<span style="padding:4px 10px;border-radius:9999px;font-size:0.75rem;font-weight:800;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;">✓ RECONCILED (CA VERIFIED)</span>`;
                return `<button type="button" onclick="markOrderReconciled('${escapeHtml(cleanOrderId)}')" style="padding:4px 12px;border-radius:8px;border:1px solid #059669;background:#059669;color:#fff;font-size:0.78rem;font-weight:700;cursor:pointer;">✓ Mark Reconciled</button>`;
            })()}
            <span class="od-badge ${getBadgeClass(paymentBadge)}">${paymentBadge}</span>
            <span class="od-badge ${getBadgeClass(fulfillBadge)}">${fulfillBadge}</span>
            ${appliedCouponCode ? `<span style="display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 900; text-transform: uppercase; background: #fef3c7; color: #451a03; border: 1px solid #fcd34d;">⭐ VIP BAND: ${escapeHtml(appliedCouponCode)}</span>` : (odIsDiscounted ? `<span style="display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 900; text-transform: uppercase; background: #fef3c7; color: #451a03; border: 1px solid #fcd34d;">⭐ VIP BAND: DISCOUNTED</span>` : '')}
            <div class="od-date">Placed on ${placedDateStr}</div>
        </div>
        <div class="od-actions">
            ${moreActionsBtnHtml}
            ${collectPaymentBtnHtml}
        </div>
    </div>

    ${(() => {
        const maxReschedule = Math.max(0, ...items.map(it => parseInt(it.reschedule_count, 10) || 0));
        if (maxReschedule > 0) {
            let historyList = [];
            items.forEach(it => {
                try {
                    const h = JSON.parse(it.reschedule_history || '[]');
                    if (Array.isArray(h)) historyList.push(...h);
                } catch(e) {}
            });
            // deduplicate
            const uniqueHistory = [];
            const seen = new Set();
            historyList.forEach(h => {
                const k = `${h.rescheduled_at}_${h.from_date}_${h.to_date}_${h.from_time}_${h.to_time}`;
                if (!seen.has(k)) {
                    seen.add(k);
                    uniqueHistory.push(h);
                }
            });

            return `
                <div style="border: 1px solid rgba(59,130,246,0.35); background: linear-gradient(90deg, rgba(59,130,246,0.12), rgba(30,58,138,0.08), rgba(255,255,255,0.02)); border-radius: 12px; padding: 1rem 1.25rem; margin-bottom: 1.25rem;">
                    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span style="font-size: 1.3rem;">🔄</span>
                            <div>
                                <div style="font-size: 0.88rem; font-weight: 800; color: #93c5fd; text-transform: uppercase; letter-spacing: 0.5px;">
                                    Rescheduled Booking (${maxReschedule} time${maxReschedule > 1 ? 's' : ''})
                                </div>
                                <div style="font-size: 0.78rem; color: #bfdbfe; margin-top: 2px;">
                                    This order's slot or date was modified after booking.
                                </div>
                            </div>
                        </div>
                        <span style="background: rgba(59,130,246,0.2); color: #bfdbfe; border: 1px solid rgba(59,130,246,0.4); padding: 3px 10px; border-radius: 20px; font-size: 0.75rem; font-weight: 700;">
                            Rescheduled ${maxReschedule}x
                        </span>
                    </div>
                    ${uniqueHistory.length > 0 ? `
                    <div style="margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px solid rgba(59,130,246,0.2); font-size: 0.78rem; color: #e2e8f0;">
                        <strong style="color: #60a5fa; display: block; margin-bottom: 4px;">Reschedule Log:</strong>
                        <ul style="margin: 0; padding-left: 1.2rem; display: flex; flex-direction: column; gap: 4px;">
                            ${uniqueHistory.map(h => {
                                const timeStr = h.rescheduled_at ? new Date(h.rescheduled_at).toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
                                return `<li>Moved from <del style="color: #94a3b8;">${h.from_date || ''} ${h.from_time || ''}</del> &rarr; <strong style="color: #fff;">${h.to_date || ''} ${h.to_time || ''}</strong> ${timeStr ? `<span style="color: #94a3b8;">(${timeStr} by ${h.rescheduled_by || 'staff'})</span>` : ''}</li>`;
                            }).join('')}
                        </ul>
                    </div>
                    ` : ''}
                </div>
            `;
        }
        return '';
    })()}
    ${vipCouponBannerHtml}

    <div class="od-grid">
        <!-- LEFT COL -->
        <div>
            <div class="od-card">
                <div class="od-card-title">Items (${items.length})</div>
                ${itemsHtml}
            </div>

            <div class="od-card">
                <div class="od-card-title">
                    <div>Payment info <span class="od-badge ${getBadgeClass(paymentBadge)}" style="font-size: 0.65rem; margin-left: 0.5rem;">${paymentBadge}</span></div>
                </div>
                <div class="od-summary-row">
                    <span>${hasCatalogDiscount ? 'Catalog Base Subtotal' : 'Items (Base)'}</span>
                    <span>₹${hasCatalogDiscount ? catalogBaseFormatted : baseCostFormatted}</span>
                </div>
                ${hasCatalogDiscount ? `
                <div class="od-summary-row" style="color: #4ade80;">
                    <span>Discounted Base</span>
                    <span>₹${baseCostFormatted}</span>
                </div>
                ` : ''}
                <div class="od-summary-row"><span>Shipping</span><span>₹0.00</span></div>
                <div class="od-summary-row"><span>Tax (18% GST)</span><span>₹${taxFormatted}</span></div>
                ${hasCatalogDiscount ? `
                <div class="od-summary-row" style="color: #4ade80; font-weight: 700; background: rgba(34,197,94,0.08); padding: 6px 10px; border-radius: 6px; border: 1px solid rgba(34,197,94,0.2); margin: 6px 0;">
                    <span style="display: flex; align-items: center; gap: 6px;">
                        <span>🏷️ Coupon Discount</span>
                        ${appliedCouponCode ? `<span style="font-family: monospace; background: #fef3c7; color: #451a03; border: 1px solid #fcd34d; font-size: 10px; padding: 1px 6px; border-radius: 4px; font-weight: 900;">${escapeHtml(appliedCouponCode)}</span>` : `<span style="font-family: monospace; background: #fef3c7; color: #451a03; border: 1px solid #fcd34d; font-size: 10px; padding: 1px 6px; border-radius: 4px; font-weight: 900;">${(cleanOrderId.startsWith('PAID_PILOT_') || parseFloat(priceFormatted) === 0) ? 'PILOT FREE (100% OFF)' : '50% OFF'}</span>`}
                    </span>
                    <span>-₹${(discountAmount * 1.18).toFixed(2)}</span>
                </div>
                ` : (appliedCouponCode ? `
                <div class="od-summary-row" style="color: #4ade80; font-weight: 700; background: rgba(34,197,94,0.08); padding: 6px 10px; border-radius: 6px; border: 1px solid rgba(34,197,94,0.2); margin: 6px 0;">
                    <span style="display: flex; align-items: center; gap: 6px;">
                        <span>🏷️ Coupon Discount</span>
                        <span style="font-family: monospace; background: #fef3c7; color: #451a03; border: 1px solid #fcd34d; font-size: 10px; padding: 1px 6px; border-radius: 4px; font-weight: 900;">${escapeHtml(appliedCouponCode)}</span>
                    </span>
                    <span>Applied to Booking</span>
                </div>
                ` : '')}
                <div class="od-summary-row total" style="display: flex; justify-content: space-between; align-items: center; font-size: 1.1rem; font-weight: 800; padding-top: 1rem; margin-top: 1rem; border-top: 1px solid var(--border);">
                    <span style="color: var(--text-primary, #0f172a);">Total Amount</span>
                    <span style="color: var(--gold, #e11d24); font-size: 1.25rem; font-weight: 900;">₹${priceFormatted}</span>
                </div>
                ${(!isPending && extraAmountDue > 0.01) ? `
                <div class="od-summary-row" style="display: flex; justify-content: space-between; align-items: center; margin-top: 0.75rem;">
                    <span>Already Paid</span>
                    <strong style="font-weight: 700; color: #10b981;">₹${alreadyPaidAmount.toFixed(2)}</strong>
                </div>
                ` : ''}
                <div class="od-summary-row" style="display: flex; justify-content: space-between; align-items: center; margin-top: 0.75rem; margin-bottom: 0;">
                    <span>Amount due</span>
                    <strong style="font-weight: 800; color: ${displayAmountDue > 0.01 ? '#ef4444' : '#10b981'};">₹${displayAmountDue.toFixed(2)}</strong>
                </div>
                ${displayAmountDue > 0.01 ? `
                <div style="margin-top: 0.9rem; padding: 0.75rem; border-radius: 10px; background: rgba(239,68,68,0.08); border: 1px solid rgba(239,68,68,0.3); display: flex; flex-direction: column; gap: 8px;">
                    <div style="font-size: 0.78rem; color: #fca5a5; font-weight: 600;">
                        ${(!isPending && extraAmountDue > 0.01) ? 'Balance difference pending after reschedule/upgrade.' : 'Payment pending for this booking.'}
                    </div>
                    <button type="button" id="btnSendDuePaymentLink" onclick="sendOrderDuePaymentLink('${baseOrderId}', ${displayAmountDue.toFixed(2)})" style="width: 100%; background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #fff; border: none; padding: 0.65rem 1rem; border-radius: 8px; font-weight: 700; font-size: 0.85rem; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; box-shadow: 0 4px 12px rgba(37,99,235,0.25);">
                        <span>🔗</span> Send Payment Link (₹${displayAmountDue.toFixed(2)})
                    </button>
                </div>
                ` : ''}
                ${(order.icici_txn_id || items.find(i => i.icici_txn_id)?.icici_txn_id) ? `
                <div class="od-summary-row" style="margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px dashed rgba(255,255,255,0.1);">
                    <span style="color: var(--gold); font-size: 0.8rem;">Gateway Txn ID (ICICI)</span>
                    ${(() => {
                        const mainTxnId = order.icici_txn_id || items.find(i => i.icici_txn_id)?.icici_txn_id;
                        let extraTxnsSum = 0;
                        try {
                            const rawTxns = order.payment_transactions || items.find(i => i.payment_transactions)?.payment_transactions;
                            const txns = typeof rawTxns === 'string' ? JSON.parse(rawTxns) : (Array.isArray(rawTxns) ? rawTxns : []);
                            extraTxnsSum = txns.filter(t => t.txn_id && t.txn_id !== mainTxnId).reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
                        } catch (e) {}
                        const initialGatewayPaid = isPending ? 0 : Math.max(0, rawTotalAmount - extraAmountDue - extraTxnsSum);
                        return `<span style="font-family: monospace; font-size: 0.8rem; color: #fff; user-select: all; display: inline-flex; align-items: center; gap: 6px;">
                            ${mainTxnId} <strong style="color:#10b981;">(₹${initialGatewayPaid.toFixed(2)})</strong>
                            ${canRefund ? `<button type="button" onclick="refundOrder('${baseOrderId}', '${initialGatewayPaid.toFixed(2)}', '${mainTxnId}')" style="background: rgba(239,68,68,0.15); border: 1px solid rgba(239,68,68,0.4); color: #ef4444; font-size: 0.68rem; font-weight: 700; padding: 1px 6px; border-radius: 4px; cursor: pointer;">↩️ Refund</button>` : ''}
                        </span>`;
                    })()}
                </div>` : ''}
                ${(() => {
                    try {
                        const txns = [];
                        items.forEach(it => {
                            if (it.payment_transactions) {
                                const parsed = JSON.parse(it.payment_transactions);
                                if (Array.isArray(parsed)) parsed.forEach(t => {
                                    if (t && t.txn_id && !txns.some(x => x.txn_id === t.txn_id)) txns.push(t);
                                });
                            }
                        });
                        if (txns.length === 0) return '';
                        return txns.map(t => `
                            <div class="od-summary-row" style="margin-top: 0.4rem;">
                                <span style="color: #10b981; font-size: 0.78rem;">✓ ${escapeHtml(t.method || 'Payment')} Txn</span>
                                <span style="font-family: monospace; font-size: 0.78rem; color: #fff; user-select: all; display: inline-flex; align-items: center; gap: 6px;">
                                    ${escapeHtml(t.txn_id)} <strong style="color:#10b981;">(₹${parseFloat(t.amount || 0).toFixed(2)})</strong>
                                    ${canRefund ? `<button type="button" onclick="refundOrder('${baseOrderId}', '${parseFloat(t.amount || 0).toFixed(2)}', '${escapeHtml(t.txn_id)}')" style="background: rgba(239,68,68,0.15); border: 1px solid rgba(239,68,68,0.4); color: #ef4444; font-size: 0.68rem; font-weight: 700; padding: 1px 6px; border-radius: 4px; cursor: pointer;">↩️ Refund</button>` : ''}
                                </span>
                            </div>
                        `).join('');
                    } catch (e) { return ''; }
                })()}
                ${(() => {
                    const rawHist = items.find(i => i.payment_history && i.payment_history !== '[]')?.payment_history;
                    if (!rawHist) return '';
                    try {
                        const mainTxnId = order.icici_txn_id || items.find(i => i.icici_txn_id)?.icici_txn_id;
                        const shownTxnIds = new Set(mainTxnId ? [mainTxnId] : []);
                        items.forEach(it => {
                            if (it.payment_transactions) {
                                try {
                                    const p = JSON.parse(it.payment_transactions);
                                    if (Array.isArray(p)) p.forEach(t => { if (t && t.txn_id) shownTxnIds.add(t.txn_id); });
                                } catch (e) {}
                            }
                        });
                        const txns = JSON.parse(rawHist).filter(t => t && t.txn_id && !shownTxnIds.has(t.txn_id));
                        if (!Array.isArray(txns) || txns.length === 0) return '';
                        return txns.map(t => `
                            <div class="od-summary-row" style="margin-top: 0.4rem; font-size: 0.78rem; color: #94a3b8;">
                                <span>💳 Txn: <strong style="font-family: monospace; color: #10b981;">${escapeHtml(t.txn_id || '')}</strong></span>
                                <span style="font-weight: 700; color: #10b981; display: inline-flex; align-items: center; gap: 6px;">
                                    ₹${(parseFloat(t.amount) || 0).toFixed(2)}
                                    ${canRefund ? `<button type="button" onclick="refundOrder('${baseOrderId}', '${(parseFloat(t.amount) || 0).toFixed(2)}', '${escapeHtml(t.txn_id || '')}')" style="background: rgba(239,68,68,0.15); border: 1px solid rgba(239,68,68,0.4); color: #ef4444; font-size: 0.68rem; font-weight: 700; padding: 1px 6px; border-radius: 4px; cursor: pointer;">↩️ Refund</button>` : ''}
                                </span>
                            </div>
                        `).join('');
                    } catch (e) { return ''; }
                })()}
                ${(order.payment_ref || items.find(i => i.payment_ref)?.payment_ref) ? `
                <div class="od-summary-row" style="margin-top: 0.5rem;">
                    <span style="color: #60a5fa; font-size: 0.8rem;">Desk Payment Ref / UTR</span>
                    <span style="font-family: monospace; font-size: 0.8rem; color: #fff; user-select: all;">${order.payment_ref || items.find(i => i.payment_ref)?.payment_ref}</span>
                </div>` : ''}
                ${(order.refund_id || items.find(i => i.refund_id)?.refund_id) ? `
                <div class="od-summary-row" style="margin-top: 0.5rem;">
                    <span style="color: #ef4444; font-size: 0.8rem;">Refund Txn ID</span>
                    <span style="font-family: monospace; font-size: 0.8rem; color: #fff; user-select: all;">${order.refund_id || items.find(i => i.refund_id)?.refund_id}</span>
                </div>` : ''}
            </div>
        </div>

        <!-- RIGHT COL -->
        <div>
            <div class="od-card">
                <div class="od-card-title">Order info</div>
                
                <div class="od-info-group">
                    <div class="od-info-label">Contact info</div>
                    <div class="od-info-value" style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.5rem;">
                        <div style="width: 24px; height: 24px; background: #60a5fa; color: #fff; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 0.7rem; font-weight: 700;">${(order.name || '?').charAt(0).toUpperCase()}</div>
                        <span style="color: #60a5fa;">${order.name || 'Customer'}</span>
                    </div>
                    <div class="od-info-value">${order.email || 'No email'}</div>
                    <div class="od-info-value">${order.phone || 'No phone'}</div>
                    <div style="margin-top: 0.5rem; display: flex; align-items: center; gap: 6px; font-size: 0.78rem;">
                        ${order.whatsapp_consent === 0 ? `
                        <span style="color: #ef4444; display: inline-flex; align-items: center; gap: 4px;">✕ WhatsApp Promo: <strong>Opted Out</strong></span>
                        ` : `
                        <span style="color: #22c55e; display: inline-flex; align-items: center; gap: 4px;">✓ WhatsApp Promo: <strong>Consent Given</strong></span>
                        `}
                    </div>
                    ${items.some(i => Number(i.players) === 2 || i.player_two_name) ? `
                    <div style="margin-top: 0.8rem; padding-top: 0.8rem; border-top: 1px dashed rgba(255,255,255,0.1);">
                        <div class="od-info-label" style="color: var(--gold); display: flex; align-items: center; gap: 4px;">👥 2-Player Pass (Multiplayer)</div>
                        ${duoItem ? `<div style="font-size:0.85rem; color:#fff; margin-top:0.2rem;">Player 2: <strong>${duoItem.player_two_name}</strong></div>` : `<div style="font-size:0.8rem; color:#aaa; margin-top:0.2rem;">Duo entry permitted (2 participants)</div>`}
                    </div>` : ''}
                </div>
            </div>

            <div class="od-card">
                <div class="od-card-title">Promotional Pass / Coupon</div>
                <div style="font-size: 0.82rem; color: var(--muted); margin-bottom: 0.5rem;">
                    ${appliedCouponCode ? `Current Applied Code: <strong style="color: var(--gold); font-family: monospace;">${escapeHtml(appliedCouponCode)}</strong>` : 'No coupon attached to this order.'}
                </div>
                <button type="button" onclick="promptSetOrderCoupon('${escapeHtml(baseOrderId)}', '${escapeHtml(appliedCouponCode)}')" style="width: 100%; padding: 0.6rem 0.8rem; background: rgba(229,184,105,0.1); border: 1px dashed rgba(229,184,105,0.35); border-radius: 8px; color: var(--gold); font-family: inherit; font-size: 0.82rem; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
                    <span>🏷️</span> ${appliedCouponCode ? 'Change / Remove Coupon Code' : '+ Attach VIP / Discount Coupon Code'}
                </button>
            </div>

            <div class="od-card">
                <div class="od-card-title">Tags</div>
                <button style="width: 100%; padding: 0.75rem; background: transparent; border: 1px dashed rgba(255,255,255,0.2); border-radius: 8px; color: #60a5fa; font-family: 'Outfit'; cursor: pointer; text-align: left;">+ Assign Tags</button>
            </div>
        </div>
    </div>
        `;

        if (tab) tab.style.display = 'none';
        view.classList.add('active');
        view.style.display = 'block';
        window.scrollTo({ top: 0, behavior: 'smooth' });

    } catch (err) {
        console.error('Error rendering order details for:', baseOrderId, err);
        const tab = document.getElementById('tab-bookings');
        if (tab) tab.style.display = '';
        alert('Could not open order details: ' + err.message);
    }
};

window.promptSetOrderCoupon = async (baseOrderId, currentCoupon) => {
    const input = prompt("Enter VIP / Discount Coupon Code for this order (leave blank to remove):", currentCoupon || "");
    if (input === null) return; // User pressed Cancel
    const cleanCoupon = input.trim().toUpperCase();

    try {
        const res = await fetchAuth(`/api/admin/bookings/order/${encodeURIComponent(baseOrderId)}/update-details`, {
            method: 'PUT',
            body: JSON.stringify({ applied_coupon: cleanCoupon })
        });
        const data = await res.json();
        if (res.ok && data.success) {
            // Update local memory
            (window.allBookings || []).forEach(b => {
                let base = b.order_id || '';
                const parts = base.split('_');
                if (parts[1] === 'SP' && parts.length >= 4) {
                    base = parts.slice(0, 3).join('_');
                } else if (parts.length >= 4) {
                    base = parts.slice(0, 3).join('_');
                }
                if (base === baseOrderId) {
                    b.applied_coupon = cleanCoupon || null;
                }
            });

            // Re-render order details and bookings list
            openOrderDetails(baseOrderId);
            if (typeof renderBookings === 'function' && Array.isArray(window.allBookings)) {
                renderBookings(window.allBookings);
            }
        } else {
            alert(data.error || 'Failed to update coupon on order.');
        }
    } catch (err) {
        console.error('Error updating coupon:', err);
        alert('Server error updating coupon.');
    }
};

window.startEditItemWristband = (itemId, currentVal, baseOrderId) => {
    const container = document.getElementById(`od-band-container-${itemId}`);
    if (!container) return;

    container.innerHTML = `
        <div style="display: inline-flex; align-items: center; gap: 4px; background: rgba(0,0,0,0.4); border: 1px solid rgba(229,184,105,0.4); padding: 2px 6px; border-radius: 6px;">
            <input type="text" id="od-band-input-${itemId}" value="${escapeHtml(currentVal || '')}" placeholder="e.g. 104, BND-01" style="width: 110px; font-size: 0.75rem; font-family: monospace; font-weight: 700; color: #fff; background: transparent; border: none; outline: none;" onkeydown="if(event.key==='Enter') saveItemWristband(${itemId}, '${baseOrderId}'); if(event.key==='Escape') openOrderDetails('${baseOrderId}');" autofocus />
            <button type="button" onclick="saveItemWristband(${itemId}, '${baseOrderId}')" style="background: rgba(16,185,129,0.2); border: 1px solid rgba(16,185,129,0.4); color: #10B981; border-radius: 4px; font-size: 0.72rem; padding: 1px 6px; cursor: pointer; font-weight: 800;" title="Save">✓</button>
            <button type="button" onclick="openOrderDetails('${baseOrderId}')" style="background: rgba(239,68,68,0.2); border: 1px solid rgba(239,68,68,0.4); color: #f87171; border-radius: 4px; font-size: 0.72rem; padding: 1px 6px; cursor: pointer; font-weight: 800;" title="Cancel">✕</button>
        </div>
    `;
    const input = document.getElementById(`od-band-input-${itemId}`);
    if (input) {
        input.focus();
        input.select();
    }
};

window.saveItemWristband = async (itemId, baseOrderId) => {
    const input = document.getElementById(`od-band-input-${itemId}`);
    if (!input) return;

    const val = input.value.trim();
    try {
        const res = await fetchAuth(`/api/admin/bookings/${itemId}/wristband`, {
            method: 'PUT',
            body: JSON.stringify({ wristband_number: val })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            alert(data.error || 'Failed to update wristband number.');
            return;
        }

        // Update in-memory booking item
        if (Array.isArray(window.allBookings)) {
            const found = window.allBookings.find(b => b.id === itemId);
            if (found) found.wristband_number = val || null;
        }

        // Re-render openOrderDetails
        openOrderDetails(baseOrderId);
    } catch (err) {
        console.error('Error saving wristband number:', err);
        alert('Server error saving wristband number.');
    }
};

window.togglePaymentDropdown = (orderId, prefix, event) => {
    event.stopPropagation();
    // Close other dropdowns
    document.querySelectorAll('.custom-dropdown-menu.open').forEach(menu => {
        if (menu.id !== `pay-menu-${prefix}-${orderId}`) menu.classList.remove('open');
    });
    const menu = document.getElementById(`pay-menu-${prefix}-${orderId}`);
    if (menu) menu.classList.toggle('open');
};

window.markOrderAsRefunded = async (orderId) => {
    document.querySelectorAll('.custom-dropdown-menu.open').forEach(m => m.classList.remove('open'));
    if (!confirm(`Mark Order #${orderId} as REFUNDED?`)) return;
    const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'REFUNDED' })
    });
    if (res.ok) {
        await loadBookings();
        const view = document.getElementById('order-details-view');
        if (view && view.classList.contains('active')) openOrderDetails(orderId);
    } else {
        const data = await res.json();
        alert(data.error || 'Failed to mark as refunded');
    }
};

window.markOrderAsPaid = async (orderId) => {
    // Close all open menus
    document.querySelectorAll('.custom-dropdown-menu.open').forEach(m => m.classList.remove('open'));
    
    const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'PAID' })
    });
    
    if (res.ok) {
        await loadBookings(); // Await to ensure table is fresh
        
        // If order details view is still active, refresh it
        const view = document.getElementById('order-details-view');
        if (view && view.classList.contains('active')) {
            openOrderDetails(orderId);
        }
    } else {
        const data = await res.json();
        alert(data.error || 'Failed to update status');
    }
};

window.markOrderAsFulfilled = async (orderId) => {
    document.querySelectorAll('.custom-dropdown-menu.open').forEach(m => m.classList.remove('open'));
    const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'ATTENDED' })
    });
    if (res.ok) {
        await loadBookings();
        const view = document.getElementById('order-details-view');
        if (view && view.classList.contains('active')) openOrderDetails(orderId);
    } else {
        const data = await res.json();
        alert(data.error || 'Failed to update status');
    }
};

window.markOrderAsUnpaid = async (orderId) => {
    document.querySelectorAll('.custom-dropdown-menu.open').forEach(m => m.classList.remove('open'));
    const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'PENDING' })
    });
    if (res.ok) {
        await loadBookings();
        const view = document.getElementById('order-details-view');
        if (view && view.classList.contains('active')) openOrderDetails(orderId);
    } else {
        const data = await res.json();
        alert(data.error || 'Failed to update status');
    }
};

window.markOrderAsUnfulfilled = async (orderId) => {
    document.querySelectorAll('.custom-dropdown-menu.open').forEach(m => m.classList.remove('open'));
    // Check if the order was unpaid/pending or paid originally
    const items = (window.allBookings || []).filter(b => {
        let base = b.order_id || '';
        const parts = base.split('_');
        if ((parts[1] === 'SP' || parts[1] === 'FZ') && parts.length >= 4) {
            base = parts.slice(0, 3).join('_');
        } else if (parts.length >= 4 && !base.startsWith('PAYDUE_FZ_') && !base.startsWith('PAID_FZ_')) {
            base = parts.slice(0, 3).join('_');
        }
        return base === orderId || b.order_id === orderId;
    });

    const isUnpaidPayDue = items.some(b => String(b.order_id || '').startsWith('PAYDUE_') || b.status === 'PENDING');
    // If it was a Pay-at-Desk / PAYDUE order, restore to PENDING (Unpaid/Unfulfilled). If paid online, restore to PAID (Paid/Unfulfilled).
    const targetStatus = isUnpaidPayDue ? 'PENDING' : 'PAID';

    const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: targetStatus })
    });
    if (res.ok) {
        await loadBookings();
        const view = document.getElementById('order-details-view');
        if (view && view.classList.contains('active')) openOrderDetails(orderId);
    } else {
        const data = await res.json();
        alert(data.error || 'Failed to update status');
    }
};

window.markOrderAsNoShow = async (orderId) => {
    if (!confirm(`Mark Order #${orderId} as No Show? Slot lock will be released.`)) return;
    document.querySelectorAll('.custom-dropdown-menu.open').forEach(m => m.classList.remove('open'));
    const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'NO_SHOW' })
    });
    if (res.ok) {
        await loadBookings();
        const view = document.getElementById('order-details-view');
        if (view && view.classList.contains('active')) openOrderDetails(orderId);
    } else {
        const data = await res.json();
        alert(data.error || 'Failed to update status');
    }
};

window.cancelOrder = async (orderId) => {
    if(!confirm('Are you sure you want to cancel this order?')) return;
    document.querySelectorAll('.custom-dropdown-menu.open').forEach(m => m.classList.remove('open'));
    const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'CANCELLED' })
    });
    if (res.ok) {
        await loadBookings();
        const view = document.getElementById('order-details-view');
        if (view && view.classList.contains('active')) openOrderDetails(orderId);
    } else {
        const data = await res.json();
        alert(data.error || 'Failed to update status');
    }
};

window.refundOrder = async (orderId, totalAmount, targetTxnNo = null) => {
    document.querySelectorAll('.custom-dropdown-menu.open').forEach(m => m.classList.remove('open'));
    const inputAmount = prompt(`Enter amount to refund for Order #${orderId}${targetTxnNo ? ` (Txn: ${targetTxnNo})` : ''} (leave as ${totalAmount} for full refund):`, totalAmount);
    if (!inputAmount) return; // user cancelled prompt

    const amountNum = parseFloat(inputAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
        alert('Please enter a valid refund amount.');
        return;
    }

    if (!confirm(`Are you sure you want to refund ₹${amountNum.toFixed(2)} to the customer via ICICI Bank PG${targetTxnNo ? ` on Txn ${targetTxnNo}` : ''}? This action cannot be undone.`)) {
        return;
    }

    try {
        const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/refund`, {
            method: 'POST',
            body: JSON.stringify({ amount: amountNum, ...(targetTxnNo ? { txn_no: targetTxnNo } : {}) })
        });
        const data = await res.json();
        if (res.ok && data.success) {
            alert(`✅ Refund of ₹${amountNum.toFixed(2)} processed successfully!\nRefund Txn ID: ${data.refundTxnNo || 'N/A'}`);
            await loadBookings();
            const view = document.getElementById('order-details-view');
            if (view && view.classList.contains('active')) openOrderDetails(orderId);
        } else {
            alert(`❌ Refund Failed: ${data.error || 'Unknown error from payment gateway'}`);
        }
    } catch (err) {
        alert('Could not communicate with refund server: ' + err.message);
    }
};

// ==========================================
// AVAILABILITY SCHEDULE LOGIC
// ==========================================
const availDateSelect = document.getElementById('availDateSelect');
const availTableBody = document.getElementById('availTableBody');

const TIME_SLOTS = [
    "11AM-11:30AM","11:30AM-12PM","12PM-12:30PM","12:30PM-1PM",
    "2PM-2:30PM","2:30PM-3PM","3PM-3:30PM","3:30PM-4PM",
    "4PM-4:30PM","4:30PM-5PM","5PM-5:30PM","5:30PM-6PM",
    "6PM-6:30PM","6:30PM-7PM","7PM-7:30PM","7:30PM-8PM",
    "8PM-8:30PM","8:30PM-9PM","9PM-9:30PM","9:30PM-10PM"
];

const SIMULATORS = [
    "RC Flying Sim", "Flight Sim Pro (Airbus Edition)", "Flight Sim Pro (Boeing Edition)", "Race Sim GT", 
    "Race Sim F1", "Race Sim Jr.", "Race Sim Beginner"
];

let currentSimFilter = 'All';

function renderSimFilters() {
    const container = document.getElementById('simFilters');
    if (!container) return;
    container.innerHTML = '';
    
    const filters = ['All', ...SIMULATORS];
    filters.forEach(sim => {
        const btn = document.createElement('button');
        btn.textContent = sim;
        btn.className = 'sim-filter-btn' + (sim === currentSimFilter ? ' active' : '');
        
        // Base styling for the tabs
        btn.style.padding = '0.6rem 1.2rem';
        btn.style.borderRadius = '8px';
        btn.style.cursor = 'pointer';
        btn.style.fontSize = '0.9rem';
        btn.style.fontWeight = '600';
        btn.style.fontFamily = 'Outfit, sans-serif';
        btn.style.transition = 'all 0.2s ease';
        
        btn.addEventListener('click', () => {
            currentSimFilter = sim;
            renderSimFilters(); // re-render to update active state
            loadAvailability(); // re-render table
        });
        
        container.appendChild(btn);
    });
}

function initAvailabilityDates() {
    const today = new Date();
    const monthNames = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    
    for (let i = 0; i < 90; i++) {
        const d = new Date(today);
        d.setDate(today.getDate() + i);
        const label = `${monthNames[d.getMonth()]} ${d.getDate()} (${dayNames[d.getDay()]})`;
        const option = document.createElement('option');
        option.value = label;
        option.textContent = i === 0 ? `Today (${label})` : label;
        availDateSelect.appendChild(option);
    }

    availDateSelect.addEventListener('change', loadAvailability);
}

async function loadAvailability() {
    const selectedDate = availDateSelect.value;
    try {
        const res = await fetchAuth(`/api/admin/bookings/date/${selectedDate}`);
        const bookings = await res.json();
        
        const availGridContainer = document.getElementById('availGridContainer');
        if (!availGridContainer) return;
        availGridContainer.innerHTML = '';
        
        const activeSims = currentSimFilter === 'All' ? SIMULATORS : [currentSimFilter];
        
        TIME_SLOTS.forEach(slot => {
            // If "All Simulators" is selected, we group by time slot
            if (currentSimFilter === 'All') {
                const header = document.createElement('div');
                header.className = 'time-group-header';
                header.textContent = slot;
                availGridContainer.appendChild(header);
            }
            
            activeSims.forEach(sim => {
                const booking = bookings.find(b => b.item_name.includes(sim) && b.booking_time === slot);
                
                const card = document.createElement('div');
                card.className = 'avail-card';
                
                // Status variables
                const isBooked = !!booking;
                const statusClass = isBooked ? 'booked' : 'available';
                const statusLabel = isBooked ? 'Booked' : 'Available';
                const progressWidth = '100%'; // Full width either way, color shows status
                const customerName = isBooked ? booking.name.split(' ')[0] : 'Ready for Walk-ins';
                const badgeClass = isBooked ? 'badge-red' : 'badge-green';
                const badgeText = isBooked ? 'Unavailable' : 'Available';
                
                // View-only mode for availability slots (no walk-in popup)
                card.innerHTML = `
                    <div class="card-header">
                        <div class="card-title">${sim}</div>
                        ${currentSimFilter !== 'All' ? `<div class="card-subtitle">Slot: ${slot}</div>` : ''}
                    </div>
                    
                    <div>
                        <div class="card-status-label">${statusLabel}</div>
                        <div class="status-bar-container">
                            <div class="status-bar-fill ${statusClass}" style="width: ${progressWidth};"></div>
                        </div>
                    </div>
                    
                    <div class="card-footer">
                        <span style="font-size: 0.8rem; color: var(--muted);">${customerName}</span>
                        <span class="card-badge ${badgeClass}">${badgeText}</span>
                    </div>
                `;
                
                availGridContainer.appendChild(card);
            });
        });
        
    } catch (err) {
        console.error(err);
        const availGridContainer = document.getElementById('availGridContainer');
        if (availGridContainer) {
            availGridContainer.innerHTML = '<div class="empty-state" style="grid-column: 1 / -1;">Failed to load schedule</div>';
        }
    }
}

// ==========================================
// BLOCK / DISABLE SLOTS CONTROLLER LOGIC
// ==========================================

let currentBlockScope = 'specific_slot'; // 'specific_slot' | 'entire_day' | 'slot_all_dates'
let selectedBlockSlots = [];
let allBlockedSlotsCache = [];

window.switchAvailSubTab = (tab) => {
    const tabSched = document.getElementById('availSubTabSchedule');
    const tabBlock = document.getElementById('availSubTabBlock');
    const viewSched = document.getElementById('availViewSchedule');
    const viewBlock = document.getElementById('availViewBlock');

    if (tab === 'schedule') {
        if (tabSched) {
            tabSched.style.background = 'rgba(229,184,105,0.15)';
            tabSched.style.color = 'var(--gold)';
            tabSched.style.border = '1px solid rgba(229,184,105,0.4)';
            tabSched.style.fontWeight = '600';
        }
        if (tabBlock) {
            tabBlock.style.background = 'transparent';
            tabBlock.style.color = 'var(--muted)';
            tabBlock.style.border = '1px solid transparent';
            tabBlock.style.fontWeight = 'normal';
        }
        if (viewSched) viewSched.style.display = 'block';
        if (viewBlock) viewBlock.style.display = 'none';
        loadAvailability();
    } else {
        if (tabBlock) {
            tabBlock.style.background = 'rgba(229,184,105,0.15)';
            tabBlock.style.color = 'var(--gold)';
            tabBlock.style.border = '1px solid rgba(229,184,105,0.4)';
            tabBlock.style.fontWeight = '600';
        }
        if (tabSched) {
            tabSched.style.background = 'transparent';
            tabSched.style.color = 'var(--muted)';
            tabSched.style.border = '1px solid transparent';
            tabSched.style.fontWeight = 'normal';
        }
        if (viewSched) viewSched.style.display = 'none';
        if (viewBlock) viewBlock.style.display = 'block';
        initBlockSlotForm();
        loadBlockedSlotsList();
    }
};

window.handleBlockScopeChange = (scope) => {
    currentBlockScope = scope;

    const cardSpecific = document.getElementById('blockScopeCardSpecific');
    const cardDay = document.getElementById('blockScopeCardDay');
    const cardRecurring = document.getElementById('blockScopeCardRecurring');

    [cardSpecific, cardDay, cardRecurring].forEach(c => {
        if (!c) return;
        c.style.border = '1px solid var(--border)';
        c.style.background = 'rgba(255,255,255,0.02)';
    });

    if (scope === 'specific_slot' && cardSpecific) {
        cardSpecific.style.border = '1px solid var(--gold)';
        cardSpecific.style.background = 'rgba(229,184,105,0.08)';
    } else if (scope === 'entire_day' && cardDay) {
        cardDay.style.border = '1px solid var(--gold)';
        cardDay.style.background = 'rgba(229,184,105,0.08)';
    } else if (scope === 'slot_all_dates' && cardRecurring) {
        cardRecurring.style.border = '1px solid var(--gold)';
        cardRecurring.style.background = 'rgba(229,184,105,0.08)';
    }

    const dateRow = document.getElementById('blockDateRow');
    const slotsSection = document.getElementById('blockSlotsSection');

    if (scope === 'entire_day') {
        if (dateRow) dateRow.style.display = 'block';
        if (slotsSection) slotsSection.style.display = 'none';
    } else if (scope === 'slot_all_dates') {
        if (dateRow) dateRow.style.display = 'none';
        if (slotsSection) slotsSection.style.display = 'block';
    } else {
        if (dateRow) dateRow.style.display = 'block';
        if (slotsSection) slotsSection.style.display = 'block';
    }
};

window.initBlockSlotForm = () => {
    const dateSelect = document.getElementById('blockDateSelect');
    if (dateSelect && dateSelect.options.length === 0) {
        const today = new Date();
        const monthNames = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
        for (let i = 0; i < 90; i++) {
            const d = new Date(today);
            d.setDate(today.getDate() + i);
            const label = `${monthNames[d.getMonth()]} ${d.getDate()} (${dayNames[d.getDay()]})`;
            const option = document.createElement('option');
            option.value = label;
            option.textContent = i === 0 ? `Today (${label})` : label;
            dateSelect.appendChild(option);
        }
    }

    renderBlockSlotsGrid();
};

window.renderBlockSlotsGrid = () => {
    const grid = document.getElementById('blockSlotsGrid');
    if (!grid) return;
    grid.innerHTML = '';

    TIME_SLOTS.forEach(slot => {
        const isSelected = selectedBlockSlots.includes(slot);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.onclick = () => toggleBlockSlot(slot);
        btn.style.padding = '0.6rem 0.4rem';
        btn.style.borderRadius = '8px';
        btn.style.border = isSelected ? '1px solid #ef4444' : '1px solid var(--border)';
        btn.style.background = isSelected ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.03)';
        btn.style.color = isSelected ? '#ef4444' : '#fff';
        btn.style.cursor = 'pointer';
        btn.style.display = 'flex';
        btn.style.flexDirection = 'column';
        btn.style.alignItems = 'center';
        btn.style.gap = '2px';
        btn.style.fontSize = '0.78rem';
        btn.style.fontWeight = '700';

        btn.innerHTML = `
            <span>${slot}</span>
            <span style="font-size: 0.65rem; text-transform: uppercase; color: ${isSelected ? '#f87171' : 'var(--muted)'}; font-weight: 600;">
                ${isSelected ? 'Selected' : 'Available'}
            </span>
        `;
        grid.appendChild(btn);
    });

    updateBlockSelectedCount();
};

window.toggleBlockSlot = (slot) => {
    if (selectedBlockSlots.includes(slot)) {
        selectedBlockSlots = selectedBlockSlots.filter(s => s !== slot);
    } else {
        selectedBlockSlots.push(slot);
    }
    renderBlockSlotsGrid();
};

window.selectAllBlockSlots = () => {
    selectedBlockSlots = [...TIME_SLOTS];
    renderBlockSlotsGrid();
};

window.clearBlockSlots = () => {
    selectedBlockSlots = [];
    renderBlockSlotsGrid();
};

function updateBlockSelectedCount() {
    const el = document.getElementById('blockSelectedCountText');
    if (el) {
        el.textContent = `${selectedBlockSlots.length} slot${selectedBlockSlots.length !== 1 ? 's' : ''}`;
    }
}

window.submitBlockSlots = async (e) => {
    e.preventDefault();

    const simSelect = document.getElementById('blockSimulatorSelect');
    const simName = simSelect ? simSelect.value : 'ALL';
    const dateSelect = document.getElementById('blockDateSelect');
    const reasonInput = document.getElementById('blockReasonInput');
    const reason = reasonInput ? reasonInput.value.trim() : '';

    let booking_date = dateSelect ? dateSelect.value : '';
    let time_slots = [];

    if (currentBlockScope === 'entire_day') {
        time_slots = ['ALL_DAY'];
    } else if (currentBlockScope === 'slot_all_dates') {
        booking_date = 'ALL';
        if (selectedBlockSlots.length === 0) {
            alert('Please select at least 1 slot to block.');
            return;
        }
        time_slots = [...selectedBlockSlots];
    } else {
        // specific_slot
        if (selectedBlockSlots.length === 0) {
            alert('Please select at least 1 slot to block.');
            return;
        }
        time_slots = [...selectedBlockSlots];
    }

    const btn = document.getElementById('blockSubmitBtn');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span>Blocking Slots...</span>';
    }

    try {
        const res = await fetchAuth('/api/admin/blocked-slots', {
            method: 'POST',
            body: JSON.stringify({
                simulator_name: simName,
                booking_date,
                time_slots,
                reason
            })
        });

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || 'Failed to block slots');
        }

        alert('✓ Selected slots/dates have been blocked successfully!');
        if (reasonInput) reasonInput.value = '';
        selectedBlockSlots = [];
        renderBlockSlotsGrid();
        loadBlockedSlotsList();

    } catch (err) {
        console.error('Error blocking slot:', err);
        alert('Error: ' + err.message);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span>🚫</span><span>CONFIRM & BLOCK SLOT(S)</span>';
        }
    }
};

window.loadBlockedSlotsList = async () => {
    const container = document.getElementById('blockedSlotsItemsContainer');
    const countEl = document.getElementById('blockedListCount');
    if (!container) return;

    container.innerHTML = '<div style="color: var(--muted); text-align: center; padding: 3rem 0;">Loading blocked slots...</div>';

    try {
        const res = await fetchAuth('/api/admin/blocked-slots');
        const list = await res.json();
        allBlockedSlotsCache = list || [];
        if (countEl) countEl.textContent = allBlockedSlotsCache.length;
        renderFilteredBlockedSlots(allBlockedSlotsCache);
    } catch (err) {
        console.error('Failed to load blocked slots:', err);
        container.innerHTML = '<div style="color: #ef4444; text-align: center; padding: 2rem 0;">Failed to load blocked slots.</div>';
    }
};

window.filterBlockedSlotsList = () => {
    const q = (document.getElementById('blockedSearchInput')?.value || '').toLowerCase().trim();
    if (!q) {
        renderFilteredBlockedSlots(allBlockedSlotsCache);
        return;
    }
    const filtered = allBlockedSlotsCache.filter(item => {
        return (item.booking_date || '').toLowerCase().includes(q) ||
               (item.time_slot || '').toLowerCase().includes(q) ||
               (item.simulator_name || '').toLowerCase().includes(q) ||
               (item.reason || '').toLowerCase().includes(q);
    });
    renderFilteredBlockedSlots(filtered);
};

function renderFilteredBlockedSlots(list) {
    const container = document.getElementById('blockedSlotsItemsContainer');
    if (!container) return;

    if (!list || list.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; padding: 3.5rem 1rem; color: var(--muted); border: 1px dashed var(--border); border-radius: 14px;">
                <div style="font-size: 2rem; margin-bottom: 0.5rem;">✓</div>
                <div style="font-weight: 700; color: #fff; font-size: 1rem;">No Blocked Slots Found</div>
                <p style="font-size: 0.8rem; margin: 4px 0 0; color: var(--muted);">All operating slots are open for customer booking.</p>
            </div>
        `;
        return;
    }

    let html = '';
    list.forEach(item => {
        const isAllDay = item.time_slot === 'ALL_DAY';
        const isAllDates = item.booking_date === 'ALL';
        const simLabel = (item.simulator_name && item.simulator_name !== 'ALL') ? item.simulator_name : 'All Simulators';

        let dateDisplay = isAllDates ? 'All Dates (Recurring)' : item.booking_date;
        let slotDisplay = isAllDay ? 'Entire Day Locked' : item.time_slot;

        html += `
            <div style="padding: 1rem 1.2rem; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 12px; display: flex; justify-content: space-between; align-items: center; gap: 1rem;">
                <div style="display: flex; align-items: center; gap: 12px;">
                    <div style="width: 36px; height: 36px; border-radius: 50%; background: rgba(239,68,68,0.12); border: 1px solid rgba(239,68,68,0.3); color: #ef4444; display: flex; align-items: center; justify-content: center; font-size: 1rem; flex-shrink: 0;">
                        ⏰
                    </div>
                    <div>
                        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                            <span style="font-weight: 700; color: #fff; font-size: 0.95rem;">${dateDisplay}</span>
                            <span style="background: rgba(239,68,68,0.15); color: #ef4444; border: 1px solid rgba(239,68,68,0.3); border-radius: 10px; font-size: 0.72rem; font-weight: 700; padding: 2px 8px;">
                                ${slotDisplay}
                            </span>
                            <span style="background: rgba(229,184,105,0.12); color: var(--gold); border-radius: 10px; font-size: 0.7rem; font-weight: 600; padding: 2px 7px;">
                                ${simLabel}
                            </span>
                        </div>
                        <div style="font-size: 0.8rem; color: #aaa; margin-top: 3px;">
                            ${item.reason ? `<em>"${item.reason}"</em>` : '<span style="color:var(--muted)">No reason specified</span>'}
                        </div>
                    </div>
                </div>

                <button type="button" onclick="unblockSlotItem(${item.id})" style="background: rgba(239,68,68,0.1); color: #ef4444; border: 1px solid rgba(239,68,68,0.3); border-radius: 8px; padding: 0.45rem 0.9rem; font-size: 0.8rem; font-weight: 700; cursor: pointer; display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
                    <span>🗑️</span> Unblock
                </button>
            </div>
        `;
    });

    container.innerHTML = html;
}

window.unblockSlotItem = async (id) => {
    if (!confirm('Are you sure you want to unblock this slot/date and make it available for booking again?')) return;

    try {
        const res = await fetchAuth(`/api/admin/blocked-slots/${id}`, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) {
            loadBlockedSlotsList();
        } else {
            alert(data.error || 'Failed to unblock slot');
        }
    } catch (err) {
        alert('Network error unblocking slot: ' + err.message);
    }
};

// ==========================================
// WALK-IN MODAL LOGIC
// ==========================================
window.openWalkinModal = (sim, time, date) => {
    document.getElementById('walkinModal').style.display = 'flex';
    document.getElementById('walkinSim').value = sim;
    document.getElementById('walkinDateTime').value = `${date} | ${time}`;
    
    // Reset inputs
    document.getElementById('walkinName').value = '';
    const remarkEl = document.getElementById('walkinRemark');
    if (remarkEl) remarkEl.value = '';
    document.getElementById('walkinPhone').value = '';
    document.getElementById('walkinEmail').value = '';
    
    // Set a default price based on sim
    let basePrice = 0;
    if (sim.includes('RC Flying Sim')) basePrice = 300;
    else if (sim.includes('Flight Sim Pro (Airbus Edition)')) basePrice = 1500;
    else if (sim.includes('Flight Sim Pro (Boeing Edition)')) basePrice = 1500;
    else if (sim.includes('Race Sim GT')) basePrice = 500;
    else if (sim.includes('Race Sim F1')) basePrice = 600;
    else if (sim.includes('Race Sim Jr.')) basePrice = 400;
    else if (sim.includes('Race Sim Beginner')) basePrice = 300;
    
    document.getElementById('walkinPrice').value = Math.round(basePrice * 1.18);
};

document.getElementById('walkinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const sim = document.getElementById('walkinSim').value;
    const datetimeStr = document.getElementById('walkinDateTime').value.split(' | ');
    const date = datetimeStr[0];
    const time = datetimeStr[1];
    
    const body = {
        name: document.getElementById('walkinName').value.trim(),
        phone: document.getElementById('walkinPhone').value.trim(),
        email: document.getElementById('walkinEmail').value.trim(),
        item_name: sim,
        booking_date: date,
        booking_time: time,
        price: parseFloat(document.getElementById('walkinPrice').value) || 0,
        status: document.getElementById('walkinStatus').value,
        staff_remark: (document.getElementById('walkinRemark')?.value || '').trim()
    };
    
    const res = await fetchAuth('/api/admin/bookings', {
        method: 'POST',
        body: JSON.stringify(body)
    });
    
    const data = await res.json();
    if (data.success) {
        document.getElementById('walkinModal').style.display = 'none';
        loadAvailability();
        loadBookings(); // refresh bookings table as well
    } else {
        alert(data.error || 'Failed to create booking');
    }
});

// ==========================================
// INVENTORY REPORT VIEW
// ==========================================

function populateInventoryMonthDropdown() {
    const select = document.getElementById('inventoryReportFilter');
    if (!select) return;
    const currentVal = select.value;
    if (select.options && select.options.length > 1 && currentVal) {
        // Already populated, preserve existing selection
        return;
    }
    select.innerHTML = '';

    // "All Time" option
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All Time';
    select.appendChild(allOpt);

    // Generate past 3 months through next 6 months
    const now = new Date();
    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    for (let i = -3; i <= 6; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
        const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = `${monthNames[d.getMonth()]} ${d.getFullYear()}`;
        if (currentVal ? val === currentVal : i === 0) {
            opt.selected = true;
        }
        select.appendChild(opt);
    }
}

async function loadInventoryReport() {
    const select = document.getElementById('inventoryReportFilter');
    const month = select ? select.value : 'all';
    const tbody = document.getElementById('inventoryReportTableBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="5" style="padding: 3rem; text-align: center; color: var(--muted);">Loading...</td></tr>';

    try {
        const res = await fetchAuth(`/api/admin/inventory-report?month=${encodeURIComponent(month)}`);
        const data = await res.json();
        if (data.error) throw new Error(data.error);

        renderInventoryReport(data.report);
    } catch (e) {
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="5" style="padding: 3rem; text-align: center; color: #EF4444;">Failed to load inventory. Is the server running?</td></tr>';
    }
}

function renderInventoryReport(report) {
    const tbody = document.getElementById('inventoryReportTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!report || report.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="padding: 3rem; text-align: center; color: var(--muted);">No products found.</td></tr>';
        return;
    }

    report.forEach(item => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="font-weight: 600;">${item.name}</td>
            <td><span class="badge" style="background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.15); color: rgba(255,255,255,0.6); padding: 0.2rem 0.7rem; border-radius: 6px; font-size: 0.8rem;">${item.type || 'Simulator'}</span></td>
            <td style="color: #10B981; font-weight: 600;">₹${parseFloat(item.price || 0).toFixed(2)}</td>
            <td>
                <span style="display: inline-flex; align-items: center; justify-content: center; border: 1px solid #10B981; color: #10B981; background: transparent; padding: 0.15rem 0.6rem; border-radius: 4px; font-size: 0.8rem; font-weight: 500; margin-right: 8px; min-width: 80px;">
                    Empty: ${item.emptySlots}
                </span>
                <span style="display: inline-flex; align-items: center; justify-content: center; border: 1px solid #EF4444; color: #EF4444; background: transparent; padding: 0.15rem 0.6rem; border-radius: 4px; font-size: 0.8rem; font-weight: 500; min-width: 60px;">
                    Full: ${item.fullSlots}
                </span>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

let adminCouponsList = [];
let activeSimulatorNames = [];

async function initCouponSimulatorsList() {
    try {
        if (!activeSimulatorNames.length) {
            const res = await fetch('/api/products');
            if (res.ok) {
                const prods = await res.json();
                activeSimulatorNames = Array.isArray(prods) ? prods.map(p => p.name).filter(Boolean) : [];
            }
        }
    } catch (e) {
        console.warn('Could not load products for coupon simulators list', e);
    }

    if (!activeSimulatorNames.length) {
        activeSimulatorNames = [
            'RC Flying Sim',
            'Flight Sim Pro (Airbus Edition)',
            'Flight Sim Pro (Boeing Edition)',
            'Race Sim GT',
            'Race Sim F1',
            'Race Sim Jr & Play Station  PS5',
            'Race Sim Beginner',
            ' Play Station  PS5 - Station Two',
            ' Play Station  PS5 - Station One'
        ];
    }

    const renderBoxes = (containerId, prefix) => {
        const container = document.getElementById(containerId);
        if (!container || container.children.length > 0) return;
        container.innerHTML = activeSimulatorNames.map(name => `
            <label style="display:flex; align-items:center; gap:8px; font-size:0.83rem; color:rgba(255,255,255,0.85); cursor:pointer; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.06); padding:4px 8px; border-radius:6px; transition:all 0.2s;">
                <input type="checkbox" class="${prefix}-sim-checkbox" value="${name}" checked onchange="handleSimCheckboxChange('${prefix}')">
                <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${name}">${name}</span>
            </label>
        `).join('');
    };

    renderBoxes('couponSimulatorsList', 'single');
    renderBoxes('bulkCouponSimulatorsList', 'bulk');
}

window.toggleAllSimsSelect = (checked, prefix) => {
    const cbs = document.querySelectorAll(`.${prefix}-sim-checkbox`);
    cbs.forEach(cb => cb.checked = checked);
};

window.handleSimCheckboxChange = (prefix) => {
    const cbs = document.querySelectorAll(`.${prefix}-sim-checkbox`);
    const allMaster = document.getElementById(prefix === 'single' ? 'couponAllSims' : 'bulkCouponAllSims');
    const allChecked = Array.from(cbs).every(cb => cb.checked);
    if (allMaster) allMaster.checked = allChecked;
};

function getSelectedSimulators(prefix) {
    const allMaster = document.getElementById(prefix === 'single' ? 'couponAllSims' : 'bulkCouponAllSims');
    const cbs = document.querySelectorAll(`.${prefix}-sim-checkbox`);
    if (allMaster && allMaster.checked) {
        return null; // Store-wide
    }
    const selected = Array.from(cbs).filter(cb => cb.checked).map(cb => cb.value);
    if (selected.length === 0 || selected.length === cbs.length) {
        return null; // All selected or none selected treated as store-wide
    }
    return selected;
}

async function loadCoupons() {
    await initCouponSimulatorsList();
    const tbody = document.getElementById('couponsTableBody');
    const res = await fetchAuth('/api/admin/coupons');
    adminCouponsList = await res.json();
    
    tbody.innerHTML = '';
    if (!adminCouponsList.length) {
        tbody.innerHTML = '<tr><td colspan="8" style="padding:3rem; text-align:center; color:rgba(255,255,255,0.35);">No coupons added yet</td></tr>';
        return;
    }
    const renderCouponRow = (c, isChild = false, parentId = '') => {
        const tr = document.createElement('tr');
        if (isChild) {
            tr.classList.add(`child-of-${parentId}`);
            tr.style.display = 'none';
            tr.style.background = 'rgba(0,0,0,0.2)';
        }
        
        const usesText = c.max_uses != null ? `${c.used_count || 0} / ${c.max_uses}` : `${c.used_count || 0} / ∞`;
        const expiryText = c.expires_at ? new Date(c.expires_at).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' }) : '—';
        const now = new Date();
        const isExpired = c.expires_at && new Date(c.expires_at) < now;
        const isExhausted = c.max_uses != null && (c.used_count || 0) >= c.max_uses;
        const statusBadge = (isExpired || isExhausted)
            ? `<span class="badge-cancelled" style="padding:0.2rem 0.5rem; border-radius:4px; font-size:0.75rem;">Inactive</span>`
            : `<span class="badge-attended" style="padding:0.2rem 0.5rem; border-radius:4px; font-size:0.75rem;">Active</span>`;
        
        const prefixSpacing = isChild ? '<span style="display:inline-block; width:20px;"></span>↳ ' : '';
        
        let allowedSimsDisplay = '<span style="color:rgba(255,255,255,0.7); font-size:0.85rem;">All Simulators</span>';
        if (c.allowed_simulators) {
            try {
                const parsed = typeof c.allowed_simulators === 'string' ? JSON.parse(c.allowed_simulators) : c.allowed_simulators;
                if (Array.isArray(parsed) && parsed.length > 0 && !parsed.includes('ALL')) {
                    const label = parsed.length === 1 ? parsed[0] : `${parsed.length} Simulators`;
                    allowedSimsDisplay = `<span title="${parsed.join(', ')}" style="color:var(--gold); font-size:0.8rem; background:rgba(229,184,105,0.12); border:1px solid rgba(229,184,105,0.3); padding:2px 8px; border-radius:12px; font-weight:600; cursor:help;">🎯 ${label}</span>`;
                }
            } catch(e){}
        }

        const sessionLimitDisplay = c.max_sessions ? `<span style="color:#4ade80; font-weight:600; font-size:0.85rem;">Max ${c.max_sessions} session${c.max_sessions > 1 ? 's' : ''}</span>` : `<span style="color:rgba(255,255,255,0.4); font-size:0.85rem;">Unlimited</span>`;

        tr.innerHTML = `
            <td style="font-weight:700; letter-spacing:2px; font-family:monospace; color:#e5b869">${prefixSpacing}${c.code} <div style="margin-top:4px; ${isChild ? 'margin-left: 35px;' : ''}">${statusBadge}</div></td>
            <td style="text-transform:capitalize; color:rgba(255,255,255,0.7)">${c.type === 'percent' ? 'Percentage' : 'Flat Amount'}</td>
            <td style="font-weight:600">${c.type === 'percent' ? c.value + '%' : '₹' + c.value}</td>
            <td>${allowedSimsDisplay}</td>
            <td>${sessionLimitDisplay}</td>
            <td style="color:rgba(255,255,255,0.7)">${usesText}</td>
            <td style="color:rgba(255,255,255,0.7)">${expiryText}</td>
            <td>
                <button class="btn btn-gold" onclick="editCoupon('${c.code}')" style="margin-right:0.5rem; padding:0.4rem 0.8rem; font-size:0.8rem;">Edit</button>
                <button class="btn btn-delete" onclick="deleteCoupon('${c.code}')" style="padding:0.4rem 0.8rem; font-size:0.8rem;">Delete</button>
            </td>
        `;
        tbody.appendChild(tr);
    };

    const groups = {};
    window.bulkCouponGroups = groups;
    
    adminCouponsList.forEach(c => {
        let prefix = c.code;
        const match = c.code.match(/^(.*?)(\d+)$/);
        if (match) {
            prefix = match[1];
        } else {
            const dashIndex = c.code.lastIndexOf('-');
            if (dashIndex > 0) prefix = c.code.substring(0, dashIndex + 1);
        }

        const groupKey = `${prefix}_${c.type}_${c.value}`;
        if (!groups[groupKey]) {
            groups[groupKey] = {
                id: 'grp_' + Math.random().toString(36).substr(2, 9),
                prefix: prefix || c.code,
                type: c.type,
                value: c.value,
                coupons: []
            };
        }
        groups[groupKey].coupons.push(c);
    });

    Object.values(groups).forEach(g => {
        // Store group id for easy lookup
        groups[g.id] = g; 
        
        if (g.coupons.length === 1) {
            renderCouponRow(g.coupons[0]);
        } else {
            // Render group header
            const tr = document.createElement('tr');
            tr.style.cursor = 'pointer';
            tr.style.background = 'rgba(255,255,255,0.03)';
            tr.onclick = (e) => {
                if(e.target.tagName === 'BUTTON') return;
                const children = document.querySelectorAll('.child-of-' + g.id);
                const expandIcon = tr.querySelector('.expand-icon');
                const isHidden = children[0].style.display === 'none';
                children.forEach(el => el.style.display = isHidden ? 'table-row' : 'none');
                if (expandIcon) expandIcon.textContent = isHidden ? '▼' : '▶';
            };
            
            tr.innerHTML = `
                <td style="font-weight:700; color:#e5b869">
                    <span class="expand-icon" style="display:inline-block; width:15px; font-size:0.8rem;">▶</span> 
                    ${g.prefix}*** <span style="color:var(--muted); font-size:0.8rem; margin-left:0.5rem; font-weight: 400;">(${g.coupons.length} bulk codes)</span>
                </td>
                <td style="text-transform:capitalize; color:rgba(255,255,255,0.7)">${g.type === 'percent' ? 'Percentage' : 'Flat Amount'}</td>
                <td style="font-weight:600">${g.type === 'percent' ? g.value + '%' : '₹' + g.value}</td>
                <td colspan="4" style="color:var(--muted); font-size:0.85rem;">Click to expand/collapse</td>
                <td>
                    <button class="btn btn-delete" onclick="deleteBulkCoupons('${g.id}')" style="padding:0.4rem 0.8rem; font-size:0.8rem;">Delete All</button>
                </td>
            `;
            tbody.appendChild(tr);

            // Render children
            g.coupons.forEach(c => renderCouponRow(c, true, g.id));
        }
    });
}

// ---- Add/Edit/Delete Coupons ----
window.editCoupon = (code) => {
    const coupon = adminCouponsList.find(c => c.code === code);
    if (!coupon) return;
    
    document.getElementById('couponFormTitle').innerText = 'Edit Coupon: ' + code;
    document.getElementById('editingCouponCode').value = code;
    
    document.getElementById('couponCode').value = coupon.code;
    document.getElementById('couponCode').disabled = true; // Cannot edit code
    document.getElementById('couponType').value = coupon.type;
    document.getElementById('couponValue').value = coupon.value;
    document.getElementById('couponExpiry').value = coupon.expires_at ? coupon.expires_at.split('T')[0] : '';
    document.getElementById('couponMaxUses').value = coupon.max_uses || '';
    document.getElementById('couponMaxSessions').value = coupon.max_sessions || '';
    
    // Set simulator checkboxes
    let allowedList = null;
    if (coupon.allowed_simulators) {
        try {
            allowedList = typeof coupon.allowed_simulators === 'string' ? JSON.parse(coupon.allowed_simulators) : coupon.allowed_simulators;
        } catch(e) {
            allowedList = [coupon.allowed_simulators];
        }
    }
    const singleMaster = document.getElementById('couponAllSims');
    const singleCbs = document.querySelectorAll('.single-sim-checkbox');
    if (!allowedList || allowedList.length === 0 || allowedList.includes('ALL')) {
        if (singleMaster) singleMaster.checked = true;
        singleCbs.forEach(cb => cb.checked = true);
    } else {
        if (singleMaster) singleMaster.checked = false;
        singleCbs.forEach(cb => {
            cb.checked = allowedList.includes(cb.value);
        });
    }

    document.getElementById('couponSubmitBtn').innerText = 'Update';
    document.getElementById('cancelEditCouponBtn').style.display = 'block';
    
    // Scroll to top
    document.querySelector('.add-coupon-card').scrollIntoView({ behavior: 'smooth' });
};

document.getElementById('cancelEditCouponBtn').addEventListener('click', () => {
    document.getElementById('addCouponForm').reset();
    document.getElementById('editingCouponCode').value = '';
    document.getElementById('couponCode').disabled = false;
    document.getElementById('couponMaxSessions').value = '';
    const singleMaster = document.getElementById('couponAllSims');
    if (singleMaster) singleMaster.checked = true;
    document.querySelectorAll('.single-sim-checkbox').forEach(cb => cb.checked = true);
    document.getElementById('couponFormTitle').innerText = '+ Add New Coupon';
    document.getElementById('couponSubmitBtn').innerText = 'Add';
    document.getElementById('cancelEditCouponBtn').style.display = 'none';
});

document.getElementById('addCouponForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editingCode = document.getElementById('editingCouponCode').value;
    const code = document.getElementById('couponCode').value.trim().toUpperCase();
    const type = document.getElementById('couponType').value;
    const value = document.getElementById('couponValue').value;
    const expires_at = document.getElementById('couponExpiry').value || null;
    const max_uses = document.getElementById('couponMaxUses').value || null;
    const max_sessions = document.getElementById('couponMaxSessions').value || null;
    const allowed_simulators = getSelectedSimulators('single');

    let res;
    if (editingCode) {
        // Update existing
        res = await fetchAuth(`/api/admin/coupons/${encodeURIComponent(editingCode)}`, {
            method: 'PUT',
            body: JSON.stringify({ type, value: parseFloat(value), expires_at, max_uses, max_sessions, allowed_simulators })
        });
    } else {
        // Add new
        res = await fetchAuth('/api/admin/coupons', {
            method: 'POST',
            body: JSON.stringify({ code, type, value: parseFloat(value), expires_at, max_uses, max_sessions, allowed_simulators })
        });
    }

    const data = await res.json();
    if (data.success) {
        document.getElementById('cancelEditCouponBtn').click(); // Reset form
        loadCoupons();
    } else {
        alert(data.error || 'Failed to save coupon');
    }
});

document.getElementById('bulkCouponForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const prefix = document.getElementById('bulkCouponPrefix').value.trim();
    const count = parseInt(document.getElementById('bulkCouponCount').value);
    const startFrom = parseInt(document.getElementById('bulkCouponStart')?.value) || 1;
    const format = document.getElementById('bulkCouponFormat').value;
    const type = document.getElementById('bulkCouponType').value;
    const value = document.getElementById('bulkCouponValue').value;
    const max_uses = document.getElementById('bulkCouponMaxUses').value || null;
    const max_sessions = document.getElementById('bulkCouponMaxSessions').value || null;
    const allowed_simulators = getSelectedSimulators('bulk');
    const btn = document.getElementById('bulkCouponSubmitBtn');

    if (!prefix || isNaN(count) || count < 1) {
        alert('Please provide a valid prefix and count.');
        return;
    }

    btn.disabled = true;
    btn.innerText = 'Generating...';

    const res = await fetchAuth('/api/admin/coupons/bulk', {
        method: 'POST',
        body: JSON.stringify({ prefix, count, start_from: startFrom, format, type, value: parseFloat(value), max_uses, max_sessions, allowed_simulators })
    });
    
    const data = await res.json();
    
    btn.disabled = false;
    btn.innerText = 'Generate';

    if (data.success) {
        document.getElementById('bulkCouponForm').reset();
        const bulkMaster = document.getElementById('bulkCouponAllSims');
        if (bulkMaster) bulkMaster.checked = true;
        document.querySelectorAll('.bulk-sim-checkbox').forEach(cb => cb.checked = true);
        alert(data.message);
        loadCoupons();
    } else {
        alert(data.error || 'Failed to generate bulk coupons');
    }
});

window.deleteCoupon = async (code) => {
    if (!confirm(`Are you sure you want to delete coupon ${code}?`)) return;
    
    const res = await fetchAuth(`/api/admin/coupons/${encodeURIComponent(code)}`, {
        method: 'DELETE'
    });
    
    if (res.ok) {
        loadCoupons();
    }
};

window.deleteBulkCoupons = async (groupId) => {
    const group = window.bulkCouponGroups[groupId];
    if (!group) return;
    
    if (!confirm(`Are you sure you want to delete all ${group.coupons.length} coupons in the ${group.prefix} series?`)) return;
    
    const codes = group.coupons.map(c => c.code);
    
    const res = await fetchAuth('/api/admin/coupons/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ codes })
    });
    
    if (res.ok) {
        loadCoupons();
    } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Failed to delete bulk coupons');
    }
};

// ==========================================
// STAFF MANAGEMENT LOGIC
// ==========================================
// Helper to toggle create account permissions box
window.togglePermBoxes = function(role) {
    const box = document.getElementById('staffPermissionsBox');
    if (box) box.style.display = role === 'super_admin' ? 'none' : 'block';
};

// Map of permission keys to labels and navigation selectors
const PERMISSION_CONFIG = [
    { key: 'bookings', label: '📅 Bookings View', navId: 'tab-bookings' },
    { key: 'edit_orders', label: '✏️ Edit / Fulfill Orders', category: 'action' },
    { key: 'delete_orders', label: '🗑️ Delete Orders', category: 'action' },
    { key: 'refunds', label: '💸 Issue Refunds (ICICI)', category: 'action' },
    { key: 'export_reports', label: '📊 Export Excel Reports', category: 'action' },
    { key: 'payment_links', label: '🔗 Payment Links', navId: 'tab-payment-links' },
    { key: 'inventory_matrix', label: '📦 Inventory', navId: 'tab-inventory-matrix' },
    { key: 'bands', label: '🎗️ Band Inventory', navId: 'tab-band-inventory' },
    { key: 'availability', label: '📅 Availability', navId: 'tab-availability' },
    { key: 'block_slots', label: '🛡️ Block Slots', navId: 'nav-block-slots' },
    { key: 'coupons', label: '🎟️ Coupons', navId: 'nav-coupons' },
    { key: 'instructors', label: '🎓 Instructors', navId: 'nav-instructors' },
    { key: 'products', label: '📦 Products', navId: 'nav-inventory' },
    { key: 'newsletter', label: '📧 Newsletter', navId: 'nav-newsletter' },
    { key: 'settings', label: '⚙️ Settings', navId: 'nav-settings' }
];

async function loadStaff() {
    const tbody = document.getElementById('staffTableBody');
    const res = await fetchAuth('/api/admin/users');
    const users = await res.json();

    tbody.innerHTML = '';
    if (!users.length) {
        tbody.innerHTML = '<tr><td colspan="4" class="empty-state">No staff accounts</td></tr>';
        return;
    }

    users.forEach(u => {
        const tr = document.createElement('tr');
        const isMainAdmin = u.username === 'admin';
        const isSuperAdmin = u.role === 'super_admin';
        const rawPerms = u.permissions !== undefined && u.permissions !== null ? u.permissions : 'bookings,availability';
        const currentPerms = rawPerms.split(',').map(p => p.trim()).filter(Boolean);

        let permsHtml = '';
        if (isMainAdmin || isSuperAdmin) {
            permsHtml = `<span style="color:var(--gold); font-size:0.8rem; font-weight:700; background:var(--gold-glow); padding:4px 10px; border-radius:20px; border:1px solid rgba(225,29,36,0.3);">✨ Full Access (All Tabs)</span>`;
        } else {
            permsHtml = `
                <div style="display:flex; flex-wrap:wrap; gap:0.4rem; max-width:420px;">
                    ${PERMISSION_CONFIG.map(p => {
                        const isChecked = currentPerms.includes(p.key);
                        return `
                            <label class="perm-pill ${isChecked ? 'active' : ''}" style="display:inline-flex; align-items:center; gap:4px; font-size:0.75rem; padding:3px 8px; border-radius:6px; cursor:pointer;">
                                <input type="checkbox" onchange="toggleUserPerm(${u.id}, '${u.username}', '${p.key}', this.checked)" ${isChecked ? 'checked' : ''}>
                                <span class="perm-label">${p.label}</span>
                            </label>
                        `;
                    }).join('')}
                </div>
            `;
        }

        tr.innerHTML = `
            <td style="font-family:monospace; font-weight:600; color:var(--text-secondary);">${u.id}</td>
            <td style="font-weight:600">
                <span class="user-name-text">${u.username}</span> 
                ${isMainAdmin ? `
                    <span style="color:var(--gold);font-size:0.75rem;margin-left:0.5rem; text-transform:uppercase; font-weight:700;">(Primary)</span>
                ` : `
                    <select class="staff-role-select" onchange="updateStaffRole(${u.id}, '${u.username}', this.value)" style="margin-top:0.3rem; display:block; padding: 0.3rem 0.6rem; border-radius: 6px; font-size: 0.75rem; font-weight: 600; outline: none; cursor: pointer;">
                        <option value="staff" ${!isSuperAdmin ? 'selected' : ''}>Staff (Custom Access)</option>
                        <option value="super_admin" ${isSuperAdmin ? 'selected' : ''}>Super Admin (All Tabs)</option>
                    </select>
                `}
            </td>
            <td>${permsHtml}</td>
            <td>
                ${!isMainAdmin ? `
                    <button class="btn btn-gold" style="padding: 0.4rem 0.8rem; font-size: 0.8rem; margin-right: 0.5rem;" onclick="resetStaffPassword(${u.id}, '${u.username}')">Reset</button>
                    <button class="btn btn-delete" style="padding: 0.4rem 0.8rem; font-size: 0.8rem;" onclick="deleteStaff(${u.id}, '${u.username}')">Delete</button>
                ` : ''}
            </td>
        `;
        tbody.appendChild(tr);
    });
}

window.toggleUserPerm = async (id, username, permKey, isChecked) => {
    try {
        const res = await fetchAuth('/api/admin/users');
        const users = await res.json();
        const user = users.find(u => u.id === id);
        if (!user) return;

        const rawPerms = user.permissions !== undefined && user.permissions !== null ? user.permissions : 'bookings,availability';
        let perms = rawPerms.split(',').map(p => p.trim()).filter(Boolean);
        if (isChecked) {
            if (!perms.includes(permKey)) perms.push(permKey);
        } else {
            perms = perms.filter(p => p !== permKey);
        }

        const updateRes = await fetchAuth(`/api/admin/users/${encodeURIComponent(id)}/role`, {
            method: 'PUT',
            body: JSON.stringify({ role: user.role, permissions: perms.join(',') })
        });
        if (updateRes.ok) {
            loadStaff();
        } else {
            alert('Failed to update staff permissions');
        }
    } catch(e) {
        console.error(e);
    }
};

document.getElementById('addStaffForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('staffUsername').value.trim();
    const role = document.getElementById('staffRole').value;
    const password = "sabharwal@65"; // Default password for new accounts

    const selectedPerms = [];
    document.querySelectorAll('input[name="newStaffPerm"]:checked').forEach(cb => {
        selectedPerms.push(cb.value);
    });

    const res = await fetchAuth('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({ 
            username, 
            password, 
            role, 
            permissions: role === 'super_admin' ? 'all' : selectedPerms.join(',')
        })
    });

    const data = await res.json();
    if (data.success) {
        document.getElementById('addStaffForm').reset();
        window.togglePermBoxes('staff');
        loadStaff();
    } else {
        alert(data.error || 'Failed to add user');
    }
});

window.deleteStaff = async (id, username) => {
    if (!confirm(`Are you sure you want to delete staff account '${username}'?`)) return;
    
    const res = await fetchAuth(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: 'DELETE'
    });
    
    const data = await res.json();
    if (res.ok) {
        loadStaff();
    } else {
        alert(data.error || 'Failed to delete user');
    }
};

window.updateStaffRole = async (id, username, newRole) => {
    const res = await fetchAuth(`/api/admin/users/${encodeURIComponent(id)}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role: newRole })
    });
    
    const data = await res.json();
    if (res.ok) {
        loadStaff();
    } else {
        alert(data.error || 'Failed to update role');
        loadStaff();
    }
};

window.resetStaffPassword = async (id, username) => {
    const customPass = prompt(`Enter new password for '${username}' (Leave blank to use default 'sabharwal@65'):`);
    if (customPass === null) return; // cancelled
    
    const passwordToSet = customPass.trim() || 'sabharwal@65';
    if (passwordToSet.length < 6) {
        alert('Password must be at least 6 characters long.');
        return;
    }

    const res = await fetchAuth(`/api/admin/users/${encodeURIComponent(id)}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: passwordToSet })
    });
    
    const data = await res.json();
    if (res.ok) {
        alert(`Password for '${username}' has been successfully set by Admin.`);
    } else {
        alert(data.error || 'Failed to reset password');
    }
};

// ==========================================
// ROLE & PERMISSIONS BASED ACCESS
// ==========================================
async function checkRole() {
    try {
        const res = await fetchAuth('/api/admin/me');
        const user = await res.json();
        
        const isSuperAdmin = user.username === 'admin' || user.role === 'super_admin';
        const userPerms = (user.permissions || '').split(',').map(p => p.trim());
        
        // Always hide staff management tab for non-superadmins
        const navStaff = document.getElementById('nav-staff');
        if (!isSuperAdmin) {
            if (navStaff) navStaff.style.display = 'none';
        } else {
            loadCoupons();
            loadStaff();
        }

        // Store user permissions globally for granular UI enforcement
        window._currentUser = user;
        window._isSuperAdmin = isSuperAdmin;
        window._userPerms = userPerms;

        if (!isSuperAdmin) {
            const hName = document.getElementById('headerProfileName');
            const hRole = document.getElementById('headerProfileRole');
            const hAvatar = document.getElementById('headerProfileAvatar');
            if (hName) hName.textContent = user.username || 'Staff';
            if (hRole) hRole.textContent = 'Staff';
            if (hAvatar) hAvatar.textContent = ((user.username || 'S')[0] || 'S').toUpperCase();
        }

        // Granular action restrictions on Bookings view
        const exportBtn = document.getElementById('exportCsvBtn');
        if (exportBtn) {
            const canExport = isSuperAdmin || userPerms.includes('export_reports') || user.permissions === 'all';
            exportBtn.style.display = canExport ? 'flex' : 'none';
        }

        // Granular sidebar button controls based on assigned permissions
        const tabMappings = {
            'bookings': document.querySelector('.nav-btn[data-target="tab-bookings"]'),
            'payment_links': document.getElementById('nav-payment-links'),
            'inventory_matrix': document.querySelector('.nav-btn[data-target="tab-inventory-matrix"]'),
            'bands': document.getElementById('nav-band-inventory'),
            'availability': document.querySelector('.nav-btn[data-target="tab-availability"]'),
            'block_slots': document.getElementById('nav-block-slots'),
            'coupons': document.getElementById('nav-coupons'),
            'instructors': document.getElementById('nav-instructors'),
            'products': document.getElementById('nav-inventory'),
            'newsletter': document.getElementById('nav-newsletter'),
            'settings': document.getElementById('nav-settings')
        };

        if (!isSuperAdmin) {
            let firstActive = null;
            Object.keys(tabMappings).forEach(key => {
                const btn = tabMappings[key];
                if (!btn) return;
                const hasAccess = userPerms.includes(key) || user.permissions === 'all';
                if (!hasAccess) {
                    btn.style.display = 'none';
                } else {
                    btn.style.display = 'flex';
                    if (!firstActive) firstActive = btn;
                }
            });

            // If active tab was hidden, auto-select first allowed tab
            const currentActiveBtn = document.querySelector('.nav-btn.active');
            if (currentActiveBtn && currentActiveBtn.style.display === 'none' && firstActive) {
                firstActive.click();
            }
        }
    } catch (e) {
        console.error('Failed to check role', e);
    }
}

// ================= INSTRUCTORS =================
async function loadInstructors() {
    const tbody = document.getElementById('instructorsTableBody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;">Loading instructors...</td></tr>';
    try {
        const res = await fetchAuth('/api/instructors');
        const data = await res.json();
        
        if (!data || data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color: var(--muted);">No instructors found.</td></tr>';
            return;
        }

        tbody.innerHTML = data.map(inst => `
            <tr>
                <td>${inst.photo_url ? `<img src="${inst.photo_url}" style="width:40px; height:40px; border-radius:50%; object-fit:cover;">` : '<div style="width:40px;height:40px;border-radius:50%;background:#383b4d;"></div>'}</td>
                <td><strong>${inst.name}</strong>${inst.username ? `<br><small style="color:var(--gold); font-weight:600;">@${inst.username}</small>` : ''}</td>
                <td>${inst.email || '-'}</td>
                <td><span class="pill" style="padding:0.25rem 0.5rem; font-size:0.75rem;">${inst.simulator_type || 'All'}</span></td>
                <td>${inst.role || '-'}</td>
                <td><span style="color: var(--gold); font-weight:600;">₹${inst.fee != null ? inst.fee : 500}</span></td>
                <td>
                    <span style="color: ${inst.status === 'Available' ? 'var(--green)' : 'var(--red)'}">${inst.status}</span>
                    ${inst.notice_hours > 0 ? `<div style="font-size: 0.7rem; color: var(--gold); margin-top: 3px; font-weight: 500;">⏱️ ${inst.notice_hours}h Prior</div>` : ''}
                    <label style="display:flex; align-items:center; gap:5px; margin-top:5px; font-size:0.72rem; color:var(--muted); cursor:pointer;">
                        <input type="checkbox" ${inst.allow_multi_sim ? 'checked' : ''} onchange="toggleInstructorMultiSim(${inst.id}, this.checked)" style="accent-color:var(--gold); cursor:pointer;">
                        <span>Multi-Sim</span>
                    </label>
                    <label style="display:flex; align-items:center; gap:5px; margin-top:3px; font-size:0.72rem; color:var(--muted); cursor:pointer;">
                        <input type="checkbox" ${inst.can_view_pilot_bookings ? 'checked' : ''} onchange="toggleInstructorPilotBookings(${inst.id}, this.checked)" style="accent-color:#0ea5e9; cursor:pointer;">
                        <span>Pilot Bookings</span>
                    </label>
                </td>
                <td>
                    <button class="btn btn-primary btn-sm" onclick='editInstructor(${JSON.stringify(inst).replace(/'/g, "&#39;")})'>Edit</button>
                    <button class="btn btn-sm" style="background:rgba(229,184,105,0.15); color:var(--gold); border:1px solid rgba(229,184,105,0.3);" onclick='resetInstructorPassword(${inst.id}, "${(inst.name || "").replace(/'/g, "\\'")}")'>Reset Pw</button>
                    <button class="btn btn-sm" style="background:rgba(248,113,113,0.1); color:var(--red);" onclick="deleteInstructor(${inst.id})">Delete</button>
                </td>
            </tr>
        `).join('');
    } catch (err) {
        console.error(err);
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:var(--red);">Failed to load instructors.</td></tr>';
    }
}

window.showAddInstructorModal = function() {
    document.getElementById('instructorForm').reset();
    document.getElementById('instructorId').value = '';
    const usernameInput = document.getElementById('instructorUsername');
    if (usernameInput) usernameInput.value = '';
    const pwInput = document.getElementById('instructorPassword');
    if (pwInput) pwInput.value = '';
    const noticeSelect = document.getElementById('instructorNoticeHours');
    if (noticeSelect) noticeSelect.value = '0';
    const multiSimCb = document.getElementById('instructorAllowMultiSim');
    if (multiSimCb) multiSimCb.checked = false;
    document.getElementById('instructorModalTitle').innerText = 'Add Instructor';
    const switchToAddBtn = document.getElementById('switchToAddBtn');
    if (switchToAddBtn) switchToAddBtn.style.display = 'none';
    const modalResetPwBtn = document.getElementById('modalResetPwBtn');
    if (modalResetPwBtn) modalResetPwBtn.style.display = 'none';
    document.getElementById('instructorModal').style.display = 'flex';
};

window.closeInstructorModal = function() {
    document.getElementById('instructorModal').style.display = 'none';
};

window.editInstructor = function(inst) {
    document.getElementById('instructorId').value = inst.id;
    document.getElementById('instructorName').value = inst.name;
    const usernameInput = document.getElementById('instructorUsername');
    if (usernameInput) usernameInput.value = inst.username || '';
    document.getElementById('instructorEmail').value = inst.email || '';
    const rawInstPhone = (inst.phone || '').trim();
    const codeSelect = document.getElementById('instructorCountryCode');
    let parsedDial = '+91';
    let parsedDigits = rawInstPhone.replace(/\D/g, '');
    if (rawInstPhone.startsWith('+') && codeSelect) {
        const matchedOpt = Array.from(codeSelect.options).find(o => rawInstPhone.startsWith(o.value));
        if (matchedOpt) {
            parsedDial = matchedOpt.value;
            parsedDigits = rawInstPhone.slice(matchedOpt.value.length).replace(/\D/g, '');
        }
    }
    if (codeSelect) codeSelect.value = parsedDial;
    document.getElementById('instructorPhone').value = parsedDigits;
    if (typeof window.setupAdminPhoneValidation === 'function') {
        window.setupAdminPhoneValidation('instructorPhone', 'instructorCountryCode');
    }
    const pwInput = document.getElementById('instructorPassword');
    if (pwInput) pwInput.value = '';
    const instTypeSelect = document.getElementById('instructorSimulatorType');
    const typeVal = inst.simulator_type || 'All';
    if (instTypeSelect) {
        if (!Array.from(instTypeSelect.options).some(opt => opt.value === typeVal)) {
            const newOpt = document.createElement('option');
            newOpt.value = typeVal;
            newOpt.textContent = typeVal;
            newOpt.style.color = '#000';
            instTypeSelect.appendChild(newOpt);
        }
        instTypeSelect.value = typeVal;
    }
    document.getElementById('instructorAge').value = inst.age || '';
    document.getElementById('instructorRole').value = inst.role || '';
    document.getElementById('instructorAchievement').value = inst.key_achievement || '';
    document.getElementById('instructorStatus').value = inst.status || 'Available';
    document.getElementById('instructorFee').value = inst.fee != null ? inst.fee : 500;
    const noticeSelect = document.getElementById('instructorNoticeHours');
    if (noticeSelect) noticeSelect.value = String(inst.notice_hours != null ? inst.notice_hours : 0);
    const multiSimCb = document.getElementById('instructorAllowMultiSim');
    if (multiSimCb) multiSimCb.checked = !!inst.allow_multi_sim;
    document.getElementById('instructorBio').value = inst.biography || '';
    document.getElementById('instructorModalTitle').innerText = 'Edit Instructor';
    const switchToAddBtn = document.getElementById('switchToAddBtn');
    if (switchToAddBtn) switchToAddBtn.style.display = 'inline-block';
    const modalResetPwBtn = document.getElementById('modalResetPwBtn');
    if (modalResetPwBtn) modalResetPwBtn.style.display = 'inline-block';
    document.getElementById('instructorModal').style.display = 'flex';
};

window.resetInstructorPassword = async function(id, name) {
    if (!confirm(`Reset password for '${name}' to the default 'havoc123'?\nThey will be required to set their own password on their next login.`)) return;
    try {
        const res = await fetchAuth(`/api/admin/instructors/${id}/reset-password`, {
            method: 'POST'
        });
        const data = await res.json();
        if (data.success) {
            alert(`Password for '${name}' has been reset to 'havoc123'.\nWhen they log in, they will be prompted to set a new password.`);
        } else {
            alert(data.error || 'Failed to reset password');
        }
    } catch (e) {
        console.error(e);
        alert('Error resetting password');
    }
};

window.quickResetModalPassword = async function() {
    const id = document.getElementById('instructorId').value;
    const name = document.getElementById('instructorName').value;
    if (!id) return;
    await window.resetInstructorPassword(id, name);
    document.getElementById('instructorPassword').value = '';
};

window.deleteInstructor = async function(id) {
    if (!confirm("Are you sure you want to delete this instructor?")) return;
    try {
        const res = await fetchAuth(`/api/admin/instructors/${id}`, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) {
            loadInstructors();
        } else {
            alert(data.error || "Failed to delete");
        }
    } catch (e) {
        console.error(e);
        alert("Error deleting instructor");
    }
};

const instructorForm = document.getElementById('instructorForm');
if (instructorForm) {
    instructorForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = document.getElementById('instructorId').value;
        const formData = new FormData();
        formData.append('name', document.getElementById('instructorName').value);
        const usernameVal = document.getElementById('instructorUsername')?.value.trim();
        if (usernameVal) formData.append('username', usernameVal);
        formData.append('email', document.getElementById('instructorEmail').value);
        const instCode = document.getElementById('instructorCountryCode')?.value || '+91';
        const instPhoneDigits = (document.getElementById('instructorPhone').value || '').replace(/\D/g, '');
        if (typeof window.getAdminPhoneRule === 'function') {
            const rule = window.getAdminPhoneRule(instCode);
            if (!rule.pattern.test(instPhoneDigits)) {
                alert(`Please enter a valid phone number for ${instCode} (${rule.desc}).`);
                return;
            }
        }
        const typedPhone = instPhoneDigits ? `${instCode}${instPhoneDigits}` : '';
        const allInstPhones = [..._instructorPhonesList];
        if (typedPhone && !allInstPhones.includes(typedPhone)) allInstPhones.push(typedPhone);
        formData.append('phone', allInstPhones.join(', '));
        formData.append('simulator_type', document.getElementById('instructorSimulatorType').value);
        formData.append('age', document.getElementById('instructorAge').value);
        formData.append('role', document.getElementById('instructorRole').value);
        formData.append('key_achievement', document.getElementById('instructorAchievement').value);
        formData.append('status', document.getElementById('instructorStatus').value);
        formData.append('fee', document.getElementById('instructorFee').value || 500);
        formData.append('notice_hours', document.getElementById('instructorNoticeHours')?.value || 0);
        formData.append('allow_multi_sim', document.getElementById('instructorAllowMultiSim')?.checked ? '1' : '0');
        formData.append('biography', document.getElementById('instructorBio').value);
        
        const pw = document.getElementById('instructorPassword')?.value.trim();
        if (pw) formData.append('password', pw);
        
        const photoFile = document.getElementById('instructorPhoto').files[0];
        if (photoFile) formData.append('image', photoFile);

        const url = id ? `/api/admin/instructors/${id}` : `/api/admin/instructors`;
        const method = id ? 'PUT' : 'POST';

        try {
            const res = await fetch(`${BACKEND_URL}${url}`, {
                method,
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData
            });
            const data = await res.json();
            if (data.success) {
                closeInstructorModal();
                loadInstructors();
            } else {
                alert(data.error || "Failed to save instructor");
            }
        } catch (err) {
            console.error(err);
            alert("Error saving instructor");
        }
    });
}

// Init
async function initDashboard() {
    initAvailabilityDates();
    renderSimFilters();
    await checkRole();
    loadBookings();
    loadAvailability();
    loadInstructors();
    populateInventoryMonthDropdown();
    loadInventoryReport();
}
initDashboard();

// ==========================================
// CHANGE MY PASSWORD LOGIC
// ==========================================
document.getElementById('cpCancelBtn').addEventListener('click', () => {
    document.getElementById('changePwModal').style.display = 'none';
    document.getElementById('cpCurrentPw').value = '';
    document.getElementById('cpNewPw').value = '';
    document.getElementById('cpConfirmPw').value = '';
    document.getElementById('cpError').style.display = 'none';
    document.getElementById('cpSuccess').style.display = 'none';
});

document.getElementById('cpSubmitBtn').addEventListener('click', async () => {
    const currentPw  = document.getElementById('cpCurrentPw').value.trim();
    const newPw      = document.getElementById('cpNewPw').value.trim();
    const confirmPw  = document.getElementById('cpConfirmPw').value.trim();
    const errorEl    = document.getElementById('cpError');
    const successEl  = document.getElementById('cpSuccess');

    errorEl.style.display = 'none';
    successEl.style.display = 'none';

    if (!currentPw || !newPw || !confirmPw) {
        errorEl.textContent = 'Please fill in all fields.';
        errorEl.style.display = 'block';
        return;
    }
    if (newPw.length < 6) {
        errorEl.textContent = 'New password must be at least 6 characters.';
        errorEl.style.display = 'block';
        return;
    }
    if (newPw !== confirmPw) {
        errorEl.textContent = 'New passwords do not match.';
        errorEl.style.display = 'block';
        return;
    }

    const btn = document.getElementById('cpSubmitBtn');
    btn.disabled = true;
    btn.textContent = 'Updating...';

    const res = await fetchAuth('/api/admin/change-my-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw })
    });
    const data = await res.json();

    btn.disabled = false;
    btn.textContent = 'Update Password';

    if (res.ok) {
        successEl.style.display = 'block';
        document.getElementById('cpCurrentPw').value = '';
        document.getElementById('cpNewPw').value = '';
        document.getElementById('cpConfirmPw').value = '';
        setTimeout(() => {
            document.getElementById('changePwModal').style.display = 'none';
            successEl.style.display = 'none';
        }, 2000);
    } else {
        errorEl.textContent = data.error || 'Failed to update password.';
        errorEl.style.display = 'block';
    }
});

// ---- Filter Sidebar & Export Logic ----
document.addEventListener('DOMContentLoaded', () => {
    // Export CSV Logic
    const exportBtn = document.getElementById('exportCsvBtn');
    const confirmExportBtn = document.getElementById('confirmExportBtn');
    
    if (exportBtn) {
        exportBtn.addEventListener('click', () => {
            let dataToExport = window.currentBookings || window.allBookings;
            if (!dataToExport || dataToExport.length === 0) {
                alert("No bookings available to export.");
                return;
            }
            document.getElementById('exportModal').style.display = 'flex';
        });
    }

    function getSelectedExportColumns() {
        const showSn = document.getElementById('exp-col-sn')?.checked;
        const showOrder = document.getElementById('exp-col-order')?.checked;
        const showName = document.getElementById('exp-col-name')?.checked;
        const showPhone = document.getElementById('exp-col-phone')?.checked;
        const showEmail = document.getElementById('exp-col-email')?.checked;
        const showDate = document.getElementById('exp-col-date')?.checked;
        const showTime = document.getElementById('exp-col-time')?.checked;
        const showType = document.getElementById('exp-col-type')?.checked;
        const showAmountReceived = document.getElementById('exp-col-amount-received')?.checked;
        const showAmountDue = document.getElementById('exp-col-amount-due')?.checked;
        const showStatus = document.getElementById('exp-col-status')?.checked;
        const showTxnId = document.getElementById('exp-col-txnid')?.checked;
        const showPayRef = document.getElementById('exp-col-payref')?.checked;
        const showSource = document.getElementById('exp-col-source')?.checked;
        const showOffer = document.getElementById('exp-col-offer')?.checked;

        return { showSn, showOrder, showName, showPhone, showEmail, showDate, showTime, showType, showAmountReceived, showAmountDue, showStatus, showTxnId, showPayRef, showSource, showOffer };
    }

    function generateReportDataset() {
        let dataToExport = window.currentBookings || window.allBookings;
        if (!dataToExport || dataToExport.length === 0) return null;

        const cols = getSelectedExportColumns();
        const activeCount = Object.values(cols).filter(Boolean).length;
        if (activeCount === 0) {
            alert("Please select at least one column to export.");
            return null;
        }

        // Sort data by booking_date then booking_time
        const sorted = [...dataToExport].sort((a, b) => {
            const dateA = new Date(a.booking_date || 0);
            const dateB = new Date(b.booking_date || 0);
            if (dateA - dateB !== 0) return dateA - dateB;
            const timeA = a.booking_time || '';
            const timeB = b.booking_time || '';
            return timeA.localeCompare(timeB);
        });

        // Helper to normalize date strings (e.g. 'November 27 (Fri)' -> 'Nov 27 (Fri)') so all slots group in the same sheet
        function normalizeSheetDate(str) {
            if (!str) return 'UNKNOWN DATE';
            let s = String(str).trim();
            const fullMonths = {
                'JANUARY': 'Jan', 'FEBRUARY': 'Feb', 'MARCH': 'Mar', 'APRIL': 'Apr',
                'MAY': 'May', 'JUNE': 'Jun', 'JULY': 'Jul', 'AUGUST': 'Aug',
                'SEPTEMBER': 'Sep', 'OCTOBER': 'Oct', 'NOVEMBER': 'Nov', 'DECEMBER': 'Dec'
            };
            for (const [full, short] of Object.entries(fullMonths)) {
                if (s.toUpperCase().startsWith(full + ' ')) {
                    s = short + s.slice(full.length);
                    break;
                }
            }
            return s;
        }

        // Group by date
        const grouped = {};
        sorted.forEach(b => {
            const d = normalizeSheetDate(b.booking_date);
            if (!grouped[d]) grouped[d] = [];
            grouped[d].push(b);
        });

        // Build 2D array of rows for universal spreadsheet/CSV creation
        const wsRows = [];
        let totalSlCounter = 1;

        // Build Header Row
        const headerRow = [];
        if (cols.showSn) { headerRow.push("TOTAL SL", "SN"); }
        if (cols.showOrder) headerRow.push("ORDER NO");
        if (cols.showName) headerRow.push("NAME");
        if (cols.showPhone) headerRow.push("PHONE NO");
        if (cols.showEmail) headerRow.push("E-MAIL ID");
        if (cols.showDate) headerRow.push("DATE");
        if (cols.showTime) headerRow.push("TIME/SLOT");
        if (cols.showType) { headerRow.push("TYPE OF SIM PODIUM", "PPT"); }
        if (cols.showAmountReceived) headerRow.push("AMOUNT RECEIVED (INR)");
        if (cols.showAmountDue) headerRow.push("AMOUNT DUE (INR)");
        if (cols.showStatus) headerRow.push("STATUS");
        if (cols.showTxnId) headerRow.push("GATEWAY TXN ID");
        if (cols.showPayRef) headerRow.push("DESK REF / UTR");
        if (cols.showSource) headerRow.push("BOOKING SOURCE");
        if (cols.showOffer) headerRow.push("OFFER / COUPON");

        wsRows.push(["HAVOC SIM PODIUM — BOOKINGS REPORT"]);
        wsRows.push([]);

        Object.keys(grouped).forEach((date, i) => {
            let displayDate = date;
            try {
                if (date.includes('-')) {
                    const dObj = new Date(date);
                    const months = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
                    const days = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
                    displayDate = `${months[dObj.getMonth()]} ${dObj.getDate()} (${days[dObj.getDay()]})`;
                }
            } catch (e) {}

            if (i > 0) wsRows.push([]); // blank separator row
            wsRows.push([`=== HAVOC SIM PODIUM — ${displayDate} ===`]); // date section title
            wsRows.push([...headerRow]); // column headers

            let dateTotalReceived = 0;
            let dateTotalDue = 0;
            let dateTotalPpt = 0;

            grouped[date].forEach(b => {
                const ppt = 1;
                const amt = parseFloat(b.price) || 0;
                dateTotalPpt += ppt;

                const rawStatus = (b.status || 'PENDING').toUpperCase();
                const isPaidOrderPrefix = String(b.order_id || '').startsWith('PAID_');
                const isPayDuePrefix = String(b.order_id || '').startsWith('PAYDUE_');
                const isRefunded = rawStatus === 'REFUNDED';
                const isCancelled = rawStatus === 'CANCELLED';
                const isAttended = rawStatus === 'ATTENDED';
                const isNoShow = rawStatus === 'NO_SHOW';
                const isCash = rawStatus === 'CASH';

                // Determine if this order was paid:
                // Online payments (PAID_ prefix or PAID/SUCCESS or attended non-PAYDUE) remain PAID even after cancellation.
                // Only if refunded is it marked REFUNDED.
                let isPaid = false;
                if (!isRefunded && !isCash) {
                    if (isPaidOrderPrefix) {
                        isPaid = true;
                    } else if (rawStatus === 'PAID' || rawStatus === 'SUCCESS') {
                        isPaid = true;
                    } else if (isAttended) {
                        isPaid = true;
                    }
                }

                const receivedAmt = isPaid ? amt : (isCash ? amt : 0);
                const dueAmt = (!isPaid && !isCash && !isRefunded && !isCancelled) ? amt : 0;

                dateTotalReceived += receivedAmt;
                dateTotalDue += dueAmt;

                const paymentLabel = isRefunded ? 'REFUNDED' : (isCash ? 'CASH' : (isPaid ? 'PAID' : 'UNPAID'));
                const fulfillLabel = isAttended ? 'FULFILLED' : (isNoShow ? 'NO SHOW' : (isCancelled ? 'CANCELLED' : (isRefunded ? 'CANCELLED' : 'UNFULFILLED')));
                const statusLabel = `${paymentLabel} / ${fulfillLabel}`;

                let formattedDate = b.booking_date;
                try {
                    if (formattedDate && formattedDate.includes('-')) {
                        const dObj = new Date(formattedDate);
                        const monthsShort = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                        formattedDate = `${monthsShort[dObj.getMonth()]}-${dObj.getDate()}`;
                    }
                } catch (e) {}

                const rowData = [];
                if (cols.showSn) { rowData.push(totalSlCounter, 1); }
                if (cols.showOrder) rowData.push(b.order_id || '');
                if (cols.showName) rowData.push(b.name || '');
                if (cols.showPhone) rowData.push(b.phone || '');
                if (cols.showEmail) rowData.push(b.email || '');
                if (cols.showDate) rowData.push(formattedDate);
                if (cols.showTime) rowData.push(b.booking_time || '');
                if (cols.showType) { rowData.push(b.item_name || '', ppt); }
                if (cols.showAmountReceived) rowData.push(receivedAmt);
                if (cols.showAmountDue) rowData.push(dueAmt);
                if (cols.showStatus) rowData.push(statusLabel);
                if (cols.showTxnId) rowData.push(b.icici_txn_id || '');
                if (cols.showPayRef) rowData.push(b.payment_ref || '');
                if (cols.showSource) {
                    const isRcFunZone = String(b.order_id || '').includes('FZ_') || String(b.name || '').includes('[HAVOC_RC_FUN_ZONE]') || Boolean(b.is_external_lock);
                    rowData.push(isRcFunZone ? "Havoc RC Fun Zone" : "Havoc Sim Podium");
                }
                if (cols.showOffer) {
                    const coupon = (b.applied_coupon || '').trim();
                    let offerText = '-';
                    if (coupon) {
                        offerText = coupon;
                    } else {
                        const CATALOG_PRICES = {
                            'rc flying sim': 354, 'race sim beginner': 354, 'race sim jr.': 472,
                            'race sim gt': 590, 'race sim f1': 708, 'flight sim pro (airbus edition)': 1770,
                            'flight sim pro (boeing edition)': 1770, 'play station ps5 - station one': 472,
                            'play station ps5 - station two': 472, 'race sim jr & play station ps5': 708
                        };
                        const bItems = Array.isArray(b.items) ? b.items : (b.item_name ? [{ item_name: b.item_name, players: b.players }] : []);
                        let catTotal = 0;
                        let matched = false;
                        bItems.forEach(it => {
                            const rName = (it.item_name || '').toLowerCase().trim();
                            const mk = Object.keys(CATALOG_PRICES).find(k => rName.includes(k) || k.includes(rName));
                            if (mk) {
                                matched = true;
                                const pl = parseInt(it.players, 10) || 1;
                                catTotal += (CATALOG_PRICES[mk] * (pl > 1 ? 1.5 : 1));
                            }
                        });
                        const actTotal = parseFloat(b.total_price || b.price) || 0;
                        if (matched && actTotal > 0 && actTotal < (catTotal - 20)) {
                            offerText = "DISCOUNTED";
                        }
                    }
                    rowData.push(offerText);
                }

                wsRows.push(rowData);
                totalSlCounter++;
            });

            // Date Total Row
            if (cols.showType || cols.showAmountReceived || cols.showAmountDue) {
                const totalRow = [];
                headerRow.forEach((h, colIdx) => {
                    if (h === "ORDER NO" || (colIdx === 0 && !cols.showOrder)) {
                        totalRow.push("DATE TOTAL");
                    } else if (h === "PPT") {
                        totalRow.push(dateTotalPpt);
                    } else if (h === "AMOUNT RECEIVED (INR)") {
                        totalRow.push(dateTotalReceived);
                    } else if (h === "AMOUNT DUE (INR)") {
                        totalRow.push(dateTotalDue);
                    } else {
                        totalRow.push("");
                    }
                });
                wsRows.push(totalRow);
            }
        });

        return wsRows;
    }

    function isPreviousPresentOrFutureBookingDate(dateStr) {
        if (!dateStr) return false;
        try {
            const clean = String(dateStr).trim().replace(/\([A-Za-z]+\)/g, '').trim();
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            
            // Previous day boundary (yesterday at 00:00:00)
            const yesterday = new Date(today);
            yesterday.setDate(today.getDate() - 1);
            yesterday.setHours(0, 0, 0, 0);

            const currentYear = today.getFullYear();

            // 1. If ISO format: YYYY-MM-DD
            if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
                const [y, m, d] = clean.split('-').map(Number);
                const target = new Date(y, m - 1, d);
                target.setHours(0, 0, 0, 0);
                return target.getTime() >= yesterday.getTime();
            }

            // 2. If DD/MM/YYYY
            if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(clean)) {
                const [d, m, y] = clean.split('/').map(Number);
                const target = new Date(y, m - 1, d);
                target.setHours(0, 0, 0, 0);
                return target.getTime() >= yesterday.getTime();
            }

            // 3. If string has 4-digit year (e.g. 'Oct 23 2026')
            if (/\b\d{4}\b/.test(clean)) {
                const target = new Date(clean);
                if (!isNaN(target.getTime())) {
                    target.setHours(0, 0, 0, 0);
                    return target.getTime() >= yesterday.getTime();
                }
            }

            // 4. If string has month and date without year (e.g. 'Oct 23') -> use current year
            const withYear = new Date(clean + ' ' + currentYear);
            if (!isNaN(withYear.getTime())) {
                withYear.setHours(0, 0, 0, 0);
                return withYear.getTime() >= yesterday.getTime();
            }
        } catch (e) {}
        return false;
    }

    if (confirmExportBtn) {
        confirmExportBtn.addEventListener('click', async () => {
            const dataToExport = window.currentBookings || window.allBookings || [];
            if (!dataToExport || dataToExport.length === 0) {
                alert("No bookings available to export.");
                return;
            }

            const cols = getSelectedExportColumns();
            const activeCount = Object.values(cols).filter(Boolean).length;
            if (activeCount === 0) {
                alert("Please select at least one column to export.");
                return;
            }

            document.getElementById('exportModal').style.display = 'none';
            const fileName = `Havoc_Bookings_Report_${new Date().toISOString().split('T')[0]}`;

            // Ensure ExcelJS is available (load dynamically if needed)
            if (typeof ExcelJS === 'undefined') {
                try {
                    await new Promise((resolve, reject) => {
                        const s = document.createElement('script');
                        s.src = 'exceljs.min.js';
                        s.onload = resolve;
                        s.onerror = () => {
                            // Fallback to CDN if local fails
                            const sCdn = document.createElement('script');
                            sCdn.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
                            sCdn.onload = resolve;
                            sCdn.onerror = reject;
                            document.head.appendChild(sCdn);
                        };
                        document.head.appendChild(s);
                    });
                } catch (e) {
                    console.error("Could not load Excel library:", e);
                    alert("Could not load Excel library. Please check your internet connection or use Download CSV.");
                    return;
                }
            }

            try {
                // Sort data by booking_date then booking_time
                const sorted = [...dataToExport].sort((a, b) => {
                    const dateA = new Date(a.booking_date || 0);
                    const dateB = new Date(b.booking_date || 0);
                    if (dateA - dateB !== 0) return dateA - dateB;
                    const timeA = a.booking_time || '';
                    const timeB = b.booking_time || '';
                    return timeA.localeCompare(timeB);
                });

                // Helper to normalize date strings (e.g. 'November 27 (Fri)' -> 'Nov 27 (Fri)') so all slots group in the same sheet
                function normalizeSheetDate(str) {
                    if (!str) return 'UNKNOWN DATE';
                    let s = String(str).trim();
                    const fullMonths = {
                        'JANUARY': 'Jan', 'FEBRUARY': 'Feb', 'MARCH': 'Mar', 'APRIL': 'Apr',
                        'MAY': 'May', 'JUNE': 'Jun', 'JULY': 'Jul', 'AUGUST': 'Aug',
                        'SEPTEMBER': 'Sep', 'OCTOBER': 'Oct', 'NOVEMBER': 'Nov', 'DECEMBER': 'Dec'
                    };
                    for (const [full, short] of Object.entries(fullMonths)) {
                        if (s.toUpperCase().startsWith(full + ' ')) {
                            s = short + s.slice(full.length);
                            break;
                        }
                    }
                    return s;
                }

                // Group by date
                const grouped = {};
                sorted.forEach(b => {
                    const d = normalizeSheetDate(b.booking_date);
                    if (!grouped[d]) grouped[d] = [];
                    grouped[d].push(b);
                });

                // Setup ExcelJS workbook
                const workbook = new ExcelJS.Workbook();
                workbook.creator = 'Havoc Sim Podium';

                // Determine active headers
                const headersConfig = [];
                if (cols.showSn) {
                    headersConfig.push({ title: "TOTAL SL", type: "green", align: "center", width: 12 });
                    headersConfig.push({ title: "SN", type: "green", align: "center", width: 8 });
                }
                if (cols.showOrder) headersConfig.push({ title: "ORDER NO", type: "pink", align: "center", width: 26 });
                if (cols.showName) headersConfig.push({ title: "NAME", type: "pink", align: "left", width: 28 });
                if (cols.showPhone) headersConfig.push({ title: "PHONE NO", type: "green", align: "center", width: 18 });
                if (cols.showEmail) headersConfig.push({ title: "E-MAIL ID", type: "green", align: "left", width: 32 });
                if (cols.showDate) headersConfig.push({ title: "DATE", type: "green", align: "center", width: 15 });
                if (cols.showTime) headersConfig.push({ title: "TIME/SLOT", type: "green", align: "center", width: 16 });
                if (cols.showType) {
                    headersConfig.push({ title: "TYPE OF SIM PODIUM", type: "green", align: "left", width: 35 });
                    headersConfig.push({ title: "PPT", type: "green", align: "center", width: 8 });
                }
                if (cols.showAmountReceived) headersConfig.push({ title: "AMOUNT RECEIVED", type: "green", align: "right", width: 20 });
                if (cols.showAmountDue) headersConfig.push({ title: "AMOUNT DUE", type: "green", align: "right", width: 18 });
                if (cols.showStatus) headersConfig.push({ title: "STATUS", type: "green", align: "center", width: 25 });
                if (cols.showTxnId) headersConfig.push({ title: "GATEWAY TXN ID", type: "pink", align: "center", width: 28 });
                if (cols.showPayRef) headersConfig.push({ title: "DESK REF / UTR", type: "green", align: "center", width: 22 });
                if (cols.showSource) headersConfig.push({ title: "BOOKING SOURCE", type: "green", align: "center", width: 24 });
                if (cols.showOffer) headersConfig.push({ title: "OFFER / COUPON", type: "pink", align: "center", width: 26 });

                const totalCols = headersConfig.length;

                const thinBorder = {
                    top: { style: 'thin', color: { argb: 'FF000000' } },
                    left: { style: 'thin', color: { argb: 'FF000000' } },
                    bottom: { style: 'thin', color: { argb: 'FF000000' } },
                    right: { style: 'thin', color: { argb: 'FF000000' } }
                };

                // Helper to populate a date section on any worksheet
                function appendDateSectionToSheet(sheet, dateKey, bookingsList, isMultiDateSheet = false, startSl = 1) {
                    // Format Date banner e.g. "Oct 3 (Sat)"
                    let dateDisplay = dateKey;
                    let tabShortName = dateKey;
                    try {
                        if (dateKey.includes('-')) {
                            const dObj = new Date(dateKey);
                            const monthsShort = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                            const daysShort = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
                            dateDisplay = `${monthsShort[dObj.getMonth()]} ${dObj.getDate()} (${daysShort[dObj.getDay()]})`;
                            tabShortName = `${monthsShort[dObj.getMonth()]} ${dObj.getDate()}`;
                        }
                    } catch (e) {}

                    // 1. DATE BANNER ROW
                    // If on multi-date sheet with multiple dates, display e.g. "HAVOC SIM PODIUM - DATE: Oct 3 (Sat)"
                    // For single date sheets, the sheet already has the main top banner
                    const dateRow = sheet.addRow([isMultiDateSheet ? `HAVOC SIM PODIUM — DATE: ${dateDisplay}` : dateDisplay]);
                    dateRow.height = 24;
                    const dateRowNumber = dateRow.number;

                    if (totalCols > 1) {
                        sheet.mergeCells(dateRowNumber, 1, dateRowNumber, totalCols);
                    }

                    for (let c = 1; c <= totalCols; c++) {
                        const cell = dateRow.getCell(c);
                        cell.fill = {
                            type: 'pattern',
                            pattern: 'solid',
                            fgColor: { argb: 'FFD1DFD1' } // Pale sage green
                        };
                        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF000000' } };
                        cell.alignment = { horizontal: 'center', vertical: 'middle' };
                        cell.border = thinBorder;
                    }

                    // 2. COLUMN HEADERS ROW
                    const headerRow = sheet.addRow(headersConfig.map(h => h.title));
                    headerRow.height = 32;
                    headerRow.eachCell((cell, colNumber) => {
                        const conf = headersConfig[colNumber - 1];
                        const isPink = conf && conf.type === 'pink';

                        cell.fill = {
                            type: 'pattern',
                            pattern: 'solid',
                            fgColor: { argb: isPink ? 'FFDCAAB4' : 'FF217238' } // Pink or Dark Forest Green
                        };
                        cell.font = {
                            name: 'Calibri',
                            size: 10,
                            bold: true,
                            color: { argb: isPink ? 'FF000000' : 'FFFFFFFF' } // White text on green, black on pink
                        };
                        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
                        cell.border = thinBorder;
                    });

                    // 3. BOOKINGS DATA ROWS
                    let datePptTotal = 0;
                    let dateAmtReceivedTotal = 0;
                    let dateAmtDueTotal = 0;
                    let slCounter = startSl;

                    bookingsList.forEach((b, bIdx) => {
                        const ppt = 1;
                        const amt = parseFloat(b.price) || 0;
                        datePptTotal += ppt;

                        const rawStatus = (b.status || 'PENDING').toUpperCase();
                        const isPaidOrderPrefix = String(b.order_id || '').startsWith('PAID_');
                        const isPayDuePrefix = String(b.order_id || '').startsWith('PAYDUE_') || b.payment_ref === 'PAYDUE';
                        const isRefunded = rawStatus === 'REFUNDED';
                        const isCancelled = rawStatus === 'CANCELLED';
                        const isAttended = rawStatus === 'ATTENDED';
                        const isNoShow = rawStatus === 'NO_SHOW';
                        const isCash = rawStatus === 'CASH';

                        // Online payments (PAID_ prefix or PAID/SUCCESS or attended non-PAYDUE) remain PAID even after cancellation.
                        // Only if refunded is it marked REFUNDED.
                        let isPaid = false;
                        if (!isRefunded && !isCash) {
                            if (isPaidOrderPrefix) {
                                isPaid = true;
                            } else if (rawStatus === 'PAID' || rawStatus === 'SUCCESS') {
                                isPaid = true;
                            } else if (isAttended) {
                                isPaid = true;
                            }
                        }

                        const receivedAmt = isPaid ? amt : (isCash ? amt : 0);
                        const dueAmt = (!isPaid && !isCash && !isRefunded && !isCancelled) ? amt : 0;

                        dateAmtReceivedTotal += receivedAmt;
                        dateAmtDueTotal += dueAmt;

                        const paymentLabel = isRefunded ? 'REFUNDED' : (isCash ? 'CASH' : (isPaid ? 'PAID' : 'UNPAID'));
                        const fulfillLabel = isAttended ? 'FULFILLED' : (isNoShow ? 'NO SHOW' : (isCancelled ? 'CANCELLED' : (isRefunded ? 'CANCELLED' : 'UNFULFILLED')));
                        const statusLabel = `${paymentLabel} / ${fulfillLabel}`;

                        let phoneVal = b.phone ? String(b.phone) : '';

                        const rowValues = [];
                        const aligns = [];

                        if (cols.showSn) {
                            // On multi-date sheet, TOTAL SL continues; SN restarts per booking/date
                            rowValues.push(slCounter, bIdx + 1);
                            aligns.push('center', 'center');
                        }
                        if (cols.showOrder) {
                            rowValues.push(b.order_id || '');
                            aligns.push('center');
                        }
                        if (cols.showName) {
                            rowValues.push(b.name || '');
                            aligns.push('left');
                        }
                        if (cols.showPhone) {
                            rowValues.push(phoneVal);
                            aligns.push('center');
                        }
                        if (cols.showEmail) {
                            rowValues.push(b.email || '');
                            aligns.push('left');
                        }
                        if (cols.showDate) {
                            rowValues.push(dateDisplay);
                            aligns.push('center');
                        }
                        if (cols.showTime) {
                            rowValues.push(b.booking_time || '');
                            aligns.push('center');
                        }
                        if (cols.showType) {
                            rowValues.push(b.item_name || '', ppt);
                            aligns.push('left', 'center');
                        }
                        if (cols.showAmountReceived) {
                            rowValues.push(`₹ ${receivedAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
                            aligns.push('right');
                        }
                        if (cols.showAmountDue) {
                            rowValues.push(`₹ ${dueAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
                            aligns.push('right');
                        }
                        if (cols.showStatus) {
                            rowValues.push(statusLabel);
                            aligns.push('center');
                        }
                        if (cols.showTxnId) {
                            rowValues.push(b.icici_txn_id || '');
                            aligns.push('center');
                        }
                        if (cols.showPayRef) {
                            rowValues.push(b.payment_ref || '');
                            aligns.push('center');
                        }
                        if (cols.showSource) {
                            const isRcFunZone = String(b.order_id || '').includes('FZ_') || String(b.name || '').includes('[HAVOC_RC_FUN_ZONE]') || Boolean(b.is_external_lock);
                            rowValues.push(isRcFunZone ? "Havoc RC Fun Zone" : "Havoc Sim Podium");
                            aligns.push('center');
                        }
                        if (cols.showOffer) {
                            const coupon = (b.applied_coupon || '').trim();
                            let offerText = '-';
                            if (coupon) {
                                offerText = coupon;
                            } else {
                                // Check standard catalog pricing discount
                                const CATALOG_PRICES = {
                                    'rc flying sim': 354, 'race sim beginner': 354, 'race sim jr.': 472,
                                    'race sim gt': 590, 'race sim f1': 708, 'flight sim pro (airbus edition)': 1770,
                                    'flight sim pro (boeing edition)': 1770, 'play station ps5 - station one': 472,
                                    'play station ps5 - station two': 472, 'race sim jr & play station ps5': 708
                                };
                                const bItems = Array.isArray(b.items) ? b.items : (b.item_name ? [{ item_name: b.item_name, players: b.players }] : []);
                                let catTotal = 0;
                                let matched = false;
                                bItems.forEach(it => {
                                    const rName = (it.item_name || '').toLowerCase().trim();
                                    const mk = Object.keys(CATALOG_PRICES).find(k => rName.includes(k) || k.includes(rName));
                                    if (mk) {
                                        matched = true;
                                        const pl = parseInt(it.players, 10) || 1;
                                        catTotal += (CATALOG_PRICES[mk] * (pl > 1 ? 1.5 : 1));
                                    }
                                });
                                const actTotal = parseFloat(b.total_price || b.price) || 0;
                                if (matched && actTotal > 0 && actTotal < (catTotal - 20)) {
                                    offerText = "DISCOUNTED";
                                }
                            }
                            rowValues.push(offerText);
                            aligns.push('center');
                        }

                        const dataRow = sheet.addRow(rowValues);
                        dataRow.height = 20;

                        dataRow.eachCell((cell, colNumber) => {
                            cell.font = { name: 'Calibri', size: 9, color: { argb: 'FF000000' } };
                            cell.alignment = {
                                horizontal: aligns[colNumber - 1] || 'center',
                                vertical: 'middle'
                            };
                            cell.border = thinBorder;
                        });

                        slCounter++;
                    });

                    // 4. TOTAL SUMMARY ROW
                    if (cols.showType || cols.showAmountReceived || cols.showAmountDue) {
                        const totalRowValues = new Array(totalCols).fill('');
                        const typeColIdx = headersConfig.findIndex(h => h.title === "TYPE OF SIM PODIUM");
                        const pptColIdx = headersConfig.findIndex(h => h.title === "PPT");
                        const amtRecColIdx = headersConfig.findIndex(h => h.title === "AMOUNT RECEIVED");
                        const amtDueColIdx = headersConfig.findIndex(h => h.title === "AMOUNT DUE");

                        if (typeColIdx !== -1) {
                            totalRowValues[typeColIdx] = 'TOTAL';
                        }
                        if (pptColIdx !== -1) {
                            totalRowValues[pptColIdx] = datePptTotal;
                        }
                        if (amtRecColIdx !== -1) {
                            totalRowValues[amtRecColIdx] = `₹ ${dateAmtReceivedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                        }
                        if (amtDueColIdx !== -1) {
                            totalRowValues[amtDueColIdx] = `₹ ${dateAmtDueTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                        }

                        const totalRow = sheet.addRow(totalRowValues);
                        totalRow.height = 22;

                        [typeColIdx, pptColIdx, amtRecColIdx, amtDueColIdx].forEach(idx => {
                            if (idx !== -1) {
                                const cell = totalRow.getCell(idx + 1);
                                cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF000000' } };
                                cell.border = thinBorder;
                                if (idx === typeColIdx) {
                                    cell.alignment = { horizontal: 'center', vertical: 'middle' };
                                } else if (idx === pptColIdx) {
                                    cell.alignment = { horizontal: 'center', vertical: 'middle' };
                                } else if (idx === amtRecColIdx || idx === amtDueColIdx) {
                                    cell.alignment = { horizontal: 'right', vertical: 'middle' };
                                }
                            }
                        });
                    }

                    return { nextSl: slCounter, tabShortName };
                }

                // Page Setup configuration to ensure Landscape mode and fit all columns on one page
                const printPageSetup = {
                    orientation: 'landscape',
                    paperSize: 9, // A4 (or 1 for Letter, 9 is standard A4)
                    fitToPage: true,
                    fitToWidth: 1,
                    fitToHeight: 0, // automatic vertical pagination
                    margins: {
                        left: 0.3,
                        right: 0.3,
                        top: 0.4,
                        bottom: 0.4,
                        header: 0.2,
                        footer: 0.2
                    }
                };

                // 1. ALL BOOKINGS TAB (Consolidated overview with all dates)
                const allSheet = workbook.addWorksheet('All Bookings', {
                    views: [{ showGridLines: true }],
                    pageSetup: printPageSetup
                });
                allSheet.columns = headersConfig.map(h => ({ width: h.width }));

                // Top Branding Banner: HAVOC SIM PODIUM
                const allSheetBrandRow = allSheet.addRow(["HAVOC SIM PODIUM — ALL BOOKINGS"]);
                allSheetBrandRow.height = 30;
                if (totalCols > 1) {
                    allSheet.mergeCells(1, 1, 1, totalCols);
                }
                for (let c = 1; c <= totalCols; c++) {
                    const bCell = allSheetBrandRow.getCell(c);
                    bCell.fill = {
                        type: 'pattern',
                        pattern: 'solid',
                        fgColor: { argb: 'FFD1DFD1' } // Pale sage green
                    };
                    bCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF0D1B2A' } };
                    bCell.alignment = { horizontal: 'center', vertical: 'middle' };
                    bCell.border = thinBorder;
                }

                let runningSl = 1;
                const dateKeys = Object.keys(grouped);
                dateKeys.forEach((dateKey, gIdx) => {
                    const res = appendDateSectionToSheet(allSheet, dateKey, grouped[dateKey], true, runningSl);
                    runningSl = res.nextSl;
                    allSheet.addRow([]); // Blank separator row between date sections
                });

                // 2. INDIVIDUAL DATE TABS (Previous Day, Present Day, and Future Dates)
                const usedSheetNames = new Set(['All Bookings']);
                dateKeys.forEach(dateKey => {
                    // Include previous day (yesterday), present day (today), and future dates
                    if (!isPreviousPresentOrFutureBookingDate(dateKey)) {
                        return;
                    }

                    let tabName = dateKey;
                    let fullDateBanner = dateKey;
                    try {
                        if (dateKey.includes('-')) {
                            const dObj = new Date(dateKey);
                            const monthsShort = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                            const monthsLong = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
                            const daysShort = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
                            const daysLong = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
                            // Formatted as "Oct 24 (Sat)" matching user reference
                            tabName = `${monthsShort[dObj.getMonth()]} ${dObj.getDate()} (${daysShort[dObj.getDay()]})`;
                            fullDateBanner = `${monthsLong[dObj.getMonth()]} ${dObj.getDate()} (${daysLong[dObj.getDay()]})`;
                        }
                    } catch (e) {}

                    // Ensure unique tab name within 31 character Excel limit
                    tabName = tabName.replace(/[\\/?*[\]:]/g, ' ').substring(0, 31).trim();
                    let uniqueTabName = tabName;
                    let counter = 1;
                    while (usedSheetNames.has(uniqueTabName)) {
                        uniqueTabName = `${tabName.substring(0, 26)} (${counter++})`;
                    }
                    usedSheetNames.add(uniqueTabName);

                    const dateSheet = workbook.addWorksheet(uniqueTabName, {
                        views: [{ showGridLines: true }],
                        pageSetup: printPageSetup
                    });
                    dateSheet.columns = headersConfig.map(h => ({ width: h.width }));

                    // Top Branding Banner: HAVOC SIM PODIUM — DATE
                    const brandRow = dateSheet.addRow([`HAVOC SIM PODIUM — ${fullDateBanner}`]);
                    brandRow.height = 30;
                    if (totalCols > 1) {
                        dateSheet.mergeCells(1, 1, 1, totalCols);
                    }
                    for (let c = 1; c <= totalCols; c++) {
                        const bCell = brandRow.getCell(c);
                        bCell.fill = {
                            type: 'pattern',
                            pattern: 'solid',
                            fgColor: { argb: 'FFD1DFD1' } // Pale sage green
                        };
                        bCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF0D1B2A' } };
                        bCell.alignment = { horizontal: 'center', vertical: 'middle' };
                        bCell.border = thinBorder;
                    }

                    // Build this specific date's table (starting SL from 1 for this date's tab)
                    appendDateSectionToSheet(dateSheet, dateKey, grouped[dateKey], false, 1);
                });

                // Generate genuine binary .xlsx
                const buffer = await workbook.xlsx.writeBuffer();
                const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = url;
                link.download = `${fileName}.xlsx`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(() => URL.revokeObjectURL(url), 1000);

            } catch (err) {
                console.error("ExcelJS export error:", err);
                alert("An error occurred while generating the Excel report: " + (err.message || err));
            }
        });
    }

    // Helper: download clean CSV with UTF-8 BOM so mobile Excel / Numbers / Google Sheets opens it without error
    function downloadCsvFromRows(rows, fileName) {
        let csvContent = "\uFEFF"; // UTF-8 BOM for perfect Excel mobile rendering
        rows.forEach(row => {
            const escaped = (row || []).map(val => {
                if (val === null || val === undefined) return '""';
                const str = String(val).replace(/"/g, '""');
                return `"${str}"`;
            });
            csvContent += escaped.join(",") + "\r\n";
        });

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${fileName}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    const filterBtn = document.getElementById('openFilterBtn');
    const filterOverlay = document.getElementById('filterOverlay');
    const filterSidebar = document.getElementById('filterSidebar');
    const closeFilterBtn = document.getElementById('closeFilterBtn');

    if (filterBtn) {
        filterBtn.addEventListener('click', () => {
            filterOverlay.classList.add('show');
            filterSidebar.classList.add('open');
        });
    }

    function closeFilter() {
        if(filterOverlay) filterOverlay.classList.remove('show');
        if(filterSidebar) filterSidebar.classList.remove('open');
    }

    if (closeFilterBtn) closeFilterBtn.addEventListener('click', closeFilter);
    if (filterOverlay) filterOverlay.addEventListener('click', closeFilter);

    // Accordion Logic
    const accordions = document.querySelectorAll('.accordion-header');
    accordions.forEach(acc => {
        acc.addEventListener('click', function() {
            this.classList.toggle('active');
            const content = this.nextElementSibling;
            if (content.style.maxHeight) {
                content.style.maxHeight = null;
            } else {
                content.style.maxHeight = content.scrollHeight + "px";
            }
        });
    });

    // Frontend Filtering Logic
    const filterInputs = document.querySelectorAll('.filter-sidebar input, .filter-sidebar select');
    filterInputs.forEach(input => {
        input.addEventListener('change', applyFilters);
        if(input.type === 'text') input.addEventListener('input', applyFilters);
    });

    const clearFiltersBtn = document.querySelector('.clear-filters');
    if(clearFiltersBtn) {
        clearFiltersBtn.addEventListener('click', () => {
            filterInputs.forEach(input => {
                if (input.type === 'radio' && input.value === 'All') input.checked = true;
                else if (input.type === 'radio') input.checked = false;
                else if (input.type === 'checkbox') input.checked = false;
                else if (input.type === 'text') input.value = '';
                else if (input.tagName === 'SELECT') input.value = '';
            });
            applyFilters();
        });
    }

    function applyFilters() {
        let filtered = [...(window.allBookings || [])];

        // 1. Date created
        const dateCreated = document.querySelector('input[name="dateCreated"]:checked')?.value;
        const customRange = document.getElementById('customDateRange');
        if (customRange) {
            customRange.style.display = dateCreated === 'Custom' ? 'flex' : 'none';
            // Recalculate accordion max-height so it doesn't cut off
            const accordionContent = customRange.closest('.accordion-content');
            if (accordionContent && accordionContent.style.maxHeight) {
                accordionContent.style.maxHeight = accordionContent.scrollHeight + "px";
            }
        }

        if (dateCreated && dateCreated !== 'All') {
            if (dateCreated === 'Custom') {
                const fromDate = document.getElementById('customDateFrom')?.value;
                const toDate = document.getElementById('customDateTo')?.value;
                if (fromDate || toDate) {
                    filtered = filtered.filter(b => {
                        const bDate = new Date(b.created_at || b.booking_date).setHours(0,0,0,0);
                        if (fromDate && bDate < new Date(fromDate).setHours(0,0,0,0)) return false;
                        if (toDate && bDate > new Date(toDate).setHours(0,0,0,0)) return false;
                        return true;
                    });
                }
            } else {
                const now = new Date();
                filtered = filtered.filter(b => {
                    const bDate = new Date(b.created_at || b.booking_date);
                    const diffTime = Math.abs(now - bDate);
                    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                    if (dateCreated === 'Last 7 days') return diffDays <= 7;
                    if (dateCreated === 'Last 14 days') return diffDays <= 14;
                    if (dateCreated === 'Last month') return diffDays <= 30;
                    return true;
                });
            }
        }

        // 2. Fulfillment status (mapped to Session status roughly)
        const fulfillmentChecks = Array.from(document.querySelectorAll('input[name="fulfillmentStatus"]:checked')).map(cb => cb.value.toUpperCase());
        if (fulfillmentChecks.length > 0) {
            filtered = filtered.filter(b => {
                const s = (b.status || '').toUpperCase();
                if (fulfillmentChecks.includes('UNFULFILLED') && s === 'PENDING') return true;
                if (fulfillmentChecks.includes('FULFILLED') && (s === 'PAID' || s === 'CASH' || s === 'ATTENDED')) return true;
                if (fulfillmentChecks.includes('CANCELED') && s === 'CANCELLED') return true;
                return false;
            });
        }

        // 3. Product Filter
        const productFilterSelect = document.getElementById('productFilterSelect');
        const selectedProduct = productFilterSelect ? productFilterSelect.value : '';
        if (selectedProduct) {
            filtered = filtered.filter(b => (b.item_name || '') === selectedProduct);
        }

        // 4. Payment status
        const paymentChecks = Array.from(document.querySelectorAll('input[name="paymentStatus"]:checked')).map(cb => cb.value.toUpperCase());
        if (paymentChecks.length > 0) {
            filtered = filtered.filter(b => {
                const s = (b.status || '').toUpperCase();
                if (paymentChecks.includes('PAID') && (s === 'PAID' || s === 'CASH' || s === 'ATTENDED')) return true;
                if (paymentChecks.includes('UNPAID') && s === 'PENDING') return true;
                if (paymentChecks.includes('CANCELED') && s === 'CANCELLED') return true;
                if (paymentChecks.includes('PENDING') && s === 'PENDING') return true;
                return false;
            });
        }

        // 5. Booking Date
        const bookingDateFilter = document.getElementById('bookingDateFilter')?.value;
        if (bookingDateFilter) {
            const filterParts = bookingDateFilter.split('-'); // ["2026", "09", "22"]
            const fMonthInt = parseInt(filterParts[1], 10) - 1;
            const fDateInt = parseInt(filterParts[2], 10);
            
            const fMonthNamesShort = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
            const fMonthNamesLong = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
            
            const fShortStr = `${fMonthNamesShort[fMonthInt]} ${fDateInt}`; // "Sep 22"
            const fLongStrPadded = `${fMonthNamesLong[fMonthInt]} ${String(fDateInt).padStart(2,'0')}`; // "September 22"
            const fLongStrUnpadded = `${fMonthNamesLong[fMonthInt]} ${fDateInt}`; // "September 22"

            filtered = filtered.filter(b => {
                if (!b.booking_date) return false;
                try {
                    let bDateStr = b.booking_date;
                    // Exact YYYY-MM-DD
                    if (/^\d{4}-\d{2}-\d{2}$/.test(bDateStr)) {
                        return bDateStr === bookingDateFilter;
                    }
                    
                    // String matching
                    if (bDateStr.includes(fShortStr) || bDateStr.includes(fLongStrPadded) || bDateStr.includes(fLongStrUnpadded)) {
                        return true;
                    }
                    
                    // Fallback to stripping parentheticals and parsing
                    const cleanDateStr = bDateStr.replace(/\s*\([a-zA-Z]+\)/, '');
                    const bDate = new Date(cleanDateStr);
                    if (!isNaN(bDate.getTime())) {
                        const m = String(bDate.getMonth() + 1).padStart(2, '0');
                        const d = String(bDate.getDate()).padStart(2, '0');
                        return m === filterParts[1] && d === filterParts[2];
                    }
                    return false;
                } catch(e) {
                    return false;
                }
            });
        }

        // 6. Booking Month
        const monthChecks = Array.from(document.querySelectorAll('input[name="bookingMonth"]:checked')).map(cb => cb.value.toUpperCase());
        if (monthChecks.length > 0) {
            const monthNamesShort = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
            const monthNamesLong = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
            filtered = filtered.filter(b => {
                if (!b.booking_date) return false;
                try {
                    let bDateStr = b.booking_date.toUpperCase();
                    if (/^\d{4}-\d{2}-\d{2}$/.test(bDateStr)) {
                        const mIndex = parseInt(bDateStr.split('-')[1], 10) - 1;
                        return monthChecks.includes(monthNamesShort[mIndex]);
                    }
                    for (let m of monthChecks) {
                        const idx = monthNamesShort.indexOf(m);
                        if (idx !== -1) {
                            if (bDateStr.includes(monthNamesShort[idx]) || bDateStr.includes(monthNamesLong[idx])) {
                                return true;
                            }
                        }
                    }
                    
                    // Fallback
                    const cleanDateStr = b.booking_date.replace(/\s*\([a-zA-Z]+\)/, '');
                    const dObj = new Date(cleanDateStr);
                    if (!isNaN(dObj.getTime())) {
                        const m = monthNamesShort[dObj.getMonth()];
                        return monthChecks.includes(m);
                    }
                    return false;
                } catch(e) {
                    return false;
                }
            });
        }

        renderBookings(filtered);
    }
});

// ---- Bulk Actions Logic ----
window.toggleBookingSelection = (e, orderId) => {
    e.stopPropagation();
    if (e.target.checked) {
        window.selectedBookings.add(orderId);
    } else {
        window.selectedBookings.delete(orderId);
    }
    updateBulkActionsUI();
    
    // Check if all are selected to update the "select all" checkbox state
    const allCheckboxes = document.querySelectorAll('.row-checkbox');
    const selectAllCheckbox = document.getElementById('selectAllBookings');
    if (selectAllCheckbox && allCheckboxes.length > 0) {
        selectAllCheckbox.checked = Array.from(allCheckboxes).every(cb => cb.checked);
    }
};

window.toggleAllBookings = (el) => {
    const checkboxes = document.querySelectorAll('.row-checkbox');
    checkboxes.forEach(cb => {
        cb.checked = el.checked;
        if (el.checked) {
            window.selectedBookings.add(cb.value);
        } else {
            window.selectedBookings.delete(cb.value);
        }
    });
    updateBulkActionsUI();
};

window.updateBulkActionsUI = () => {
    const bulkActions = document.getElementById('bulkActions');
    const bulkCount = document.getElementById('bulkCount');
    
    if (!bulkActions || !bulkCount) return;

    const isSuperAdmin = window._isSuperAdmin || (window._currentUser && (window._currentUser.username === 'admin' || window._currentUser.role === 'super_admin'));
    const userPerms = window._userPerms || [];
    const canDelete = isSuperAdmin || (window._currentUser && window._currentUser.permissions === 'all') || userPerms.includes('delete_orders');

    if (window.selectedBookings.size > 0 && canDelete) {
        bulkActions.style.display = 'flex';
        bulkCount.textContent = `${window.selectedBookings.size} selected`;
    } else {
        bulkActions.style.display = 'none';
    }
};

window.deleteSelectedBookings = async () => {
    if (window.selectedBookings.size === 0) return;
    
    const isSuperAdmin = window._isSuperAdmin || (window._currentUser && (window._currentUser.username === 'admin' || window._currentUser.role === 'super_admin'));
    const userPerms = window._userPerms || [];
    const canDelete = isSuperAdmin || (window._currentUser && window._currentUser.permissions === 'all') || userPerms.includes('delete_orders');
    if (!canDelete) {
        alert("You do not have permission to delete orders.");
        return;
    }

    if (!confirm(`Are you sure you want to delete ${window.selectedBookings.size} bookings?`)) return;
    
    try {
        const orderIds = Array.from(window.selectedBookings);
        for (const orderId of orderIds) {
            await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}`, {
                method: 'DELETE'
            });
            // Optimistically remove from window.allBookings
            if (Array.isArray(window.allBookings)) {
                const cleanTarget = String(orderId || '').replace(/^#+/, '');
                window.allBookings = window.allBookings.filter(b => {
                    const bId = String(b.order_id || '').replace(/^#+/, '');
                    return bId !== cleanTarget && !bId.startsWith(cleanTarget);
                });
            }
        }
        window.selectedBookings.clear();
        await loadBookings();
    } catch (e) {
        console.error("Failed to delete selected bookings:", e);
        alert("Failed to delete some bookings.");
    }
};

// ==========================================
// INVENTORY MANAGEMENT LOGIC
// ==========================================

let inventoryData = [];

async function loadInventory() {
    try {
        const res = await fetchAuth('/api/admin/products');
        inventoryData = await res.json();
        
        // Populate the product filter dropdown for bookings
        const productFilterSelect = document.getElementById('productFilterSelect');
        if (productFilterSelect) {
            productFilterSelect.innerHTML = '<option value="">All Products</option>';
            inventoryData.forEach(p => {
                const opt = document.createElement('option');
                opt.value = p.name;
                opt.textContent = p.name;
                productFilterSelect.appendChild(opt);
            });
        }
        
        // Populate the category filter for products
        const categoryFilter = document.getElementById('productCategoryFilter');
        if (categoryFilter) {
            const types = [...new Set(inventoryData.map(p => p.type).filter(Boolean))];
            categoryFilter.innerHTML = '<option value="all" style="color: #000;">All Categories</option>';
            types.forEach(type => {
                const opt = document.createElement('option');
                opt.value = type;
                opt.textContent = type;
                opt.style.color = '#000';
                categoryFilter.appendChild(opt);
            });
        }
        
        // Populate category select
        const typeSelect = document.getElementById('productTypeSelect');
        if (typeSelect) {
            const types = [...new Set(inventoryData.map(p => p.type).filter(Boolean))];
            typeSelect.innerHTML = '<option value="" disabled selected>Select Category</option>';
            types.forEach(type => {
                const opt = document.createElement('option');
                opt.value = type;
                opt.textContent = type;
                typeSelect.appendChild(opt);
            });
            const newOpt = document.createElement('option');
            newOpt.value = '_new_';
            newOpt.textContent = '+ Add New Category';
            typeSelect.appendChild(newOpt);
        }
        
        // Populate instructor simulator types
        const instructorTypeSelect = document.getElementById('instructorSimulatorType');
        if (instructorTypeSelect) {
            const types = [...new Set(inventoryData.map(p => p.type).filter(Boolean))];
            instructorTypeSelect.innerHTML = '<option value="All" style="color:#000;">All</option>';
            types.forEach(type => {
                const opt = document.createElement('option');
                opt.value = type;
                opt.textContent = type;
                opt.style.color = '#000';
                instructorTypeSelect.appendChild(opt);
            });
        }

        renderInventory(inventoryData);
    } catch (err) {
        console.error('Failed to load inventory', err);
    }
}


function renderInventory(products) {
    const tbody = document.getElementById('inventoryTableBody');
    if (!tbody) return;

    const countHeader = document.getElementById('productCountHeader');
    const countToolbar = document.getElementById('productCountToolbar');
    if (countHeader) countHeader.textContent = products.length;
    if (countToolbar) countToolbar.textContent = `(${products.length})`;

    if (products.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="empty-state" style="padding: 2rem; text-align: center; color: var(--muted);">No products found.</td></tr>';
        return;
    }

    tbody.innerHTML = products.map(product => {
        let stockText = product.stock_quantity <= 0 ? 'Out of stock' : 
                        (product.stock_quantity <= 15 ? 'Partially out of stock' : 'In stock');
        
        let stockHtml = `<span style="font-size: 0.85rem; color: ${product.stock_quantity <= 0 ? '#ff4040' : (product.stock_quantity <= 15 ? '#ffb300' : '#fff')}">${stockText}</span>`;
        
        let imgHtml = product.image_url ? `<img src="${product.image_url}" alt="product" style="width: 40px; height: 40px; border-radius: 6px; object-fit: cover;">` : `<div style="width:40px; height:40px; background:#333; border-radius:6px; border: 1px solid var(--border);"></div>`;

        return `
        <tr style="border-bottom: 1px solid var(--border); transition: background 0.2s; cursor: pointer;" onmouseover="this.style.background='rgba(255,255,255,0.02)'" onmouseout="this.style.background='transparent'" onclick='openProductModal(${JSON.stringify(product).replace(/'/g, "&apos;")}); hideAllActionMenus();'>
            <td style="padding: 1rem 1.5rem;" onclick="event.stopPropagation()"><input type="checkbox" style="cursor: pointer;"></td>
            <td style="padding: 1rem 1.5rem;">
                <div style="display: flex; align-items: center; gap: 1rem;">
                    ${imgHtml}
                    <div>
                        <div style="font-weight: 500; color: #fff; font-size: 0.9rem;">${product.name}</div>
                        <div style="font-size: 0.75rem; color: var(--muted);">${product.description ? product.description.substring(0, 30) + '...' : ''}</div>
                    </div>
                </div>
            </td>
            <td style="padding: 1rem 1.5rem; font-size: 0.85rem;">${product.type || 'Physical'}</td>
            <td style="padding: 1rem 1.5rem; font-size: 0.85rem;">₹${(parseFloat(product.price) || 0).toFixed(2)}</td>
            <td style="padding: 1rem 1.5rem; text-align: right; position: relative;">
                <button id="actionBtn-${product.id}" class="btn action-menu-btn" style="background: #1e40af; color: #fff; border: none; border-radius: 50%; width: 32px; height: 32px; padding: 0; display: inline-flex; align-items: center; justify-content: center; font-weight: bold; cursor: pointer; transition: all 0.2s;" onclick="toggleActionMenu(event, ${product.id})">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"></circle><circle cx="19" cy="12" r="1"></circle><circle cx="5" cy="12" r="1"></circle></svg>
                </button>
                <div id="actionMenu-${product.id}" class="action-dropdown" style="display: none; position: absolute; right: 1.5rem; top: 100%; background: #fff; border: 1px solid #e5e7eb; border-radius: 8px; z-index: 10; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06); min-width: 140px; text-align: left; overflow: hidden; padding: 0.5rem 0;">
                    <div style="padding: 0.5rem 1rem; font-size: 0.9rem; font-family: 'Outfit'; cursor: pointer; color: #1e3a8a; transition: background 0.2s; display: flex; align-items: center; gap: 0.5rem;" onmouseover="this.style.background='#f3f4f6'" onmouseout="this.style.background='transparent'" onclick='event.stopPropagation(); openProductModal(${JSON.stringify(product).replace(/'/g, "&apos;")}); hideAllActionMenus();'>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                        Edit product
                    </div>
                    <div style="padding: 0.5rem 1rem; font-size: 0.9rem; font-family: 'Outfit'; cursor: pointer; color: #1e3a8a; transition: background 0.2s; display: flex; align-items: center; gap: 0.5rem;" onmouseover="this.style.background='#f3f4f6'" onmouseout="this.style.background='transparent'" onclick='event.stopPropagation(); duplicateProduct(${product.id}); hideAllActionMenus();'>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                        Duplicate
                    </div>
                    <div style="padding: 0.5rem 1rem; font-size: 0.9rem; font-family: 'Outfit'; cursor: pointer; color: #1e3a8a; transition: background 0.2s; display: flex; align-items: center; gap: 0.5rem;" onmouseover="this.style.background='#f3f4f6'" onmouseout="this.style.background='transparent'" onclick="event.stopPropagation(); deleteProduct(${product.id}); hideAllActionMenus();">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
                        Delete
                    </div>
                </div>
            </td>
        </tr>
        `;
    }).join('');
}

function toggleActionMenu(event, id) {
    event.stopPropagation();
    const menu = document.getElementById(`actionMenu-${id}`);
    const isVisible = menu.style.display === 'block';
    hideAllActionMenus();
    if (!isVisible) {
        menu.style.display = 'block';
        const btn = document.getElementById(`actionBtn-${id}`);
        if(btn) btn.style.background = '#2563eb'; // lighter blue active
    }
}

function hideAllActionMenus() {
    document.querySelectorAll('.action-dropdown').forEach(el => el.style.display = 'none');
    document.querySelectorAll('.action-menu-btn').forEach(btn => btn.style.background = '#1e40af'); // reset to dark blue
}

document.addEventListener('click', () => {
    hideAllActionMenus();
});

window.openProductModal = (product = null) => {
    const modal = document.getElementById('productModal');
    const title = document.getElementById('productModalTitle');
    const breadcrumb = document.getElementById('productModalBreadcrumb');
    const form = document.getElementById('productForm');
    
    if (product) {
        title.textContent = product.name;
        if (breadcrumb) breadcrumb.textContent = product.name;
        document.getElementById('productId').value = product.id;
        document.getElementById('productName').value = product.name;
        document.getElementById('productType').value = product.type;
        const typeSelect = document.getElementById('productTypeSelect');
        const typeContainer = document.getElementById('productTypeContainer');
        if (typeSelect) {
            const exists = Array.from(typeSelect.options).some(opt => opt.value === product.type);
            if (exists) {
                typeSelect.value = product.type;
                if (typeContainer) typeContainer.style.display = 'none';
            } else {
                typeSelect.value = '_new_';
                if (typeContainer) typeContainer.style.display = 'block';
            }
        }
        const hideSuffixEl = document.getElementById('productHideSuffix');
        if (hideSuffixEl) hideSuffixEl.checked = !!product.hide_suffix;
        document.getElementById('productDescription').value = product.description || '';
        document.getElementById('productPrice').value = product.price;
        const pvEl = document.getElementById('productPriceVisible');
        if (pvEl) pvEl.value = product.price;
        const cpEl = document.getElementById('productComparePrice');
        if (cpEl) cpEl.value = product.compare_price || '';

        // 2-Player price handling
        const enableTwoPlayerEl = document.getElementById('productEnableTwoPlayer');
        const twoPlayerPriceEl = document.getElementById('productTwoPlayerPrice');
        const twoPlayerContainer = document.getElementById('twoPlayerPriceContainer');
        if (enableTwoPlayerEl && twoPlayerPriceEl && twoPlayerContainer) {
            if (product.two_player_price && parseFloat(product.two_player_price) > 0) {
                enableTwoPlayerEl.checked = true;
                twoPlayerPriceEl.value = product.two_player_price;
                twoPlayerContainer.style.display = 'block';
            } else {
                enableTwoPlayerEl.checked = false;
                twoPlayerPriceEl.value = '';
                twoPlayerContainer.style.display = 'none';
            }
        }

        document.getElementById('productStock').value = product.stock_quantity;
        document.getElementById('currentProductImage').textContent = product.image_url ? `Current: ${product.image_url}` : 'No current image';
        
        let opts = '[]';
        try { if (product.options) { JSON.parse(product.options); opts = product.options; } } catch(e) {}
        document.getElementById('productOptionsData').value = opts;
        
        initShopifyOptions(opts);
        
        // Populate existing images into productImagesList
        productImagesList = [];
        let existingImgUrls = [];
        if (product.images_json) {
            try {
                const parsed = JSON.parse(product.images_json);
                if (Array.isArray(parsed)) existingImgUrls = parsed;
            } catch(e) {}
        }
        if (existingImgUrls.length === 0 && product.image_url) {
            existingImgUrls = [product.image_url];
        }

        existingImgUrls.forEach((imgUrl, idx) => {
            const previewUrl = imgUrl.startsWith('data:') ? imgUrl : `/${imgUrl}`;
            productImagesList.push({
                id: 'exist_' + idx + '_' + Math.random().toString(36).substring(2, 6),
                type: 'existing',
                src: previewUrl,
                rawUrl: imgUrl
            });
        });

        updateProductImagePreviews();
    } else {
        title.textContent = 'Add Product';
        if (breadcrumb) breadcrumb.textContent = 'New Product';
        form.reset();
        const hideSuffixEl = document.getElementById('productHideSuffix');
        if (hideSuffixEl) hideSuffixEl.checked = false;
        
        const enableTwoPlayerEl = document.getElementById('productEnableTwoPlayer');
        const twoPlayerPriceEl = document.getElementById('productTwoPlayerPrice');
        const twoPlayerContainer = document.getElementById('twoPlayerPriceContainer');
        if (enableTwoPlayerEl) enableTwoPlayerEl.checked = false;
        if (twoPlayerPriceEl) twoPlayerPriceEl.value = '';
        if (twoPlayerContainer) twoPlayerContainer.style.display = 'none';

        const typeSelect = document.getElementById('productTypeSelect');
        const typeContainer = document.getElementById('productTypeContainer');
        if (typeSelect) typeSelect.value = '';
        if (typeContainer) typeContainer.style.display = 'none';
        document.getElementById('productId').value = '';
        document.getElementById('currentProductImage').textContent = '';
        initShopifyOptions('[]');
        
        // Reset image preview
        productImagesList = [];
        updateProductImagePreviews();
    }
    
    modal.style.display = 'block';
};

// --- Multi-Image State & Helpers ---
let productImagesList = []; // Array of { id, type: 'existing' | 'new', src: string, file?: File }

function updateProductImagePreviews() {
    const grid = document.getElementById('imagePreviewGrid');
    const countLabel = document.getElementById('imgCountLabel');
    if (!grid) return;
    
    grid.innerHTML = '';
    
    if (countLabel) {
        countLabel.textContent = `(${productImagesList.length} image${productImagesList.length === 1 ? '' : 's'})`;
    }

    productImagesList.forEach((item, index) => {
        const isMain = index === 0;
        const wrapper = document.createElement('div');
        wrapper.style.cssText = `position:relative; width:130px; height:130px; border-radius:8px; overflow:hidden; border:2px solid ${isMain ? '#e5b869' : 'rgba(255,255,255,0.1)'}; background:#111; display:flex; align-items:center; justify-content:center;`;
        
        wrapper.innerHTML = `
            <img src="${item.src}" style="width:100%; height:100%; object-fit:cover;" alt="Product preview">
            <span style="position:absolute; top:6px; left:6px; background:${isMain ? 'rgba(229,184,105,0.9)' : 'rgba(0,0,0,0.7)'}; color:${isMain ? '#000' : '#fff'}; font-size:0.65rem; font-weight:700; padding:2px 6px; border-radius:4px; letter-spacing:0.5px;">${isMain ? 'MAIN' : `#${index + 1}`}</span>
            ${!isMain ? `<button type="button" onclick="setProductMainImage(${index})" title="Make Main Cover" style="position:absolute; bottom:6px; left:6px; background:rgba(0,0,0,0.75); border:1px solid rgba(255,255,255,0.2); color:#e5b869; font-size:0.65rem; font-weight:600; padding:2px 6px; border-radius:4px; cursor:pointer;">Set Main</button>` : ''}
            <button type="button" onclick="removeProductImageAt(${index})" title="Remove image" style="position:absolute; top:4px; right:4px; background:rgba(0,0,0,0.75); border:none; color:#f87171; width:22px; height:22px; border-radius:50%; cursor:pointer; font-size:13px; display:flex; align-items:center; justify-content:center; line-height:1;">✕</button>
        `;
        grid.appendChild(wrapper);
    });

    const dz = document.getElementById('imageDropZone');
    if (dz) {
        dz.style.display = productImagesList.length >= 20 ? 'none' : '';
    }
}

window.setProductMainImage = (index) => {
    if (index > 0 && index < productImagesList.length) {
        const item = productImagesList.splice(index, 1)[0];
        productImagesList.unshift(item);
        updateProductImagePreviews();
    }
};

window.removeProductImageAt = (index) => {
    if (index >= 0 && index < productImagesList.length) {
        productImagesList.splice(index, 1);
        updateProductImagePreviews();
    }
};

window.closeProductModal = () => {
    document.getElementById('productModal').style.display = 'none';
    productImagesList = [];
    updateProductImagePreviews();
};

window.handleProductImageChange = (input) => {
    if (input.files && input.files.length > 0) {
        Array.from(input.files).forEach(file => {
            const reader = new FileReader();
            reader.onload = (e) => {
                productImagesList.push({
                    id: 'new_' + Math.random().toString(36).substring(2, 9),
                    type: 'new',
                    src: e.target.result,
                    file: file
                });
                updateProductImagePreviews();
            };
            reader.readAsDataURL(file);
        });
        input.value = ''; // Reset input so same file can be re-selected if needed
    }
};

window.handleProductImageDrop = (event) => {
    const files = event.dataTransfer.files;
    if (files && files.length > 0) {
        Array.from(files).forEach(file => {
            if (!file.type.startsWith('image/')) return;
            const reader = new FileReader();
            reader.onload = (e) => {
                productImagesList.push({
                    id: 'new_' + Math.random().toString(36).substring(2, 9),
                    type: 'new',
                    src: e.target.result,
                    file: file
                });
                updateProductImagePreviews();
            };
            reader.readAsDataURL(file);
        });
    }
};

window.deleteProduct = async (id) => {
    if (!confirm('Are you sure you want to delete this product?')) return;
    try {
        const res = await fetchAuth(`/api/admin/products/${id}`, { method: 'DELETE' });
        if (res.ok) {
            loadInventory();
        } else {
            alert('Failed to delete product');
        }
    } catch (err) {
        alert('Error connecting to server');
    }
};

window.duplicateProduct = async (id) => {
    try {
        const res = await fetchAuth(`/api/admin/products/${id}/duplicate`, { method: 'POST' });
        const data = await res.json();
        if (data.success) {
            loadInventory();
        } else {
            alert(data.error || 'Failed to duplicate product');
        }
    } catch (err) {
        alert('Error connecting to server');
    }
};

const productForm = document.getElementById('productForm');
if (productForm) {
    productForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = document.getElementById('productId').value;
        const formData = new FormData();
        formData.append('name', document.getElementById('productName').value);
        formData.append('type', document.getElementById('productType').value);
        formData.append('description', document.getElementById('productDescription').value);
        formData.append('price', document.getElementById('productPrice').value);
        formData.append('compare_price', document.getElementById('productComparePrice').value || '');
        const enableTwoPlayer = document.getElementById('productEnableTwoPlayer')?.checked;
        const twoPlayerPriceVal = enableTwoPlayer ? (document.getElementById('productTwoPlayerPrice')?.value || '') : '';
        formData.append('two_player_price', twoPlayerPriceVal);
        formData.append('stock_quantity', document.getElementById('productStock').value);
        formData.append('options', document.getElementById('productOptionsData').value);
        const hideSuffixEl = document.getElementById('productHideSuffix');
        if (hideSuffixEl) formData.append('hide_suffix', hideSuffixEl.checked ? '1' : '0');
        
        // Build ordered image list & append files
        let newFileCounter = 0;
        const imageOrder = [];
        productImagesList.forEach(item => {
            if (item.type === 'existing') {
                imageOrder.push({ type: 'existing', url: item.rawUrl || item.src });
            } else if (item.type === 'new' && item.file) {
                imageOrder.push({ type: 'new', fileIndex: newFileCounter });
                formData.append('images', item.file);
                newFileCounter++;
            }
        });
        formData.append('image_order', JSON.stringify(imageOrder));
        
        try {
            const url = id ? `/api/admin/products/${id}` : '/api/admin/products';
            const method = id ? 'PUT' : 'POST';
            
            const res = await fetch(`${BACKEND_URL}${url}`, {
                method,
                headers: { 'Authorization': `Bearer ${token}` }, // NO Content-Type for FormData
                body: formData
            });
            
            if (res.ok) {
                closeProductModal();
                loadInventory();
            } else {
                const errData = await res.json().catch(() => ({}));
                alert(errData.error || errData.message || 'Failed to save product');
            }
        } catch (err) {
            alert('Error connecting to server: ' + (err.message || 'Network issue'));
        }
    });
}

// Initial load
document.addEventListener('DOMContentLoaded', () => {
    loadInventory();
    
    const inventoryFilter = document.getElementById('inventoryMonthFilter');
    if (inventoryFilter) {
        inventoryFilter.addEventListener('change', () => {
            if (typeof inventoryData !== 'undefined') {
                renderInventory(inventoryData);
            }
        });
    }

    const searchInput = document.getElementById('productSearchInput');
    const categoryFilter = document.getElementById('productCategoryFilter');
    
    function filterProducts() {
        if (!inventoryData) return;
        const query = (searchInput ? searchInput.value : '').toLowerCase();
        const category = categoryFilter ? categoryFilter.value : 'all';
        
        const filtered = inventoryData.filter(p => {
            const matchesQuery = ((p.name || '').toLowerCase().includes(query)) || ((p.type || '').toLowerCase().includes(query));
            const matchesCategory = category === 'all' || p.type === category;
            return matchesQuery && matchesCategory;
        });
        renderInventory(filtered);
    }

    if (searchInput) {
        searchInput.addEventListener('input', filterProducts);
    }
    if (categoryFilter) {
        categoryFilter.addEventListener('change', filterProducts);
    }

    const bookingSearchInput = document.getElementById('bookingSearchInput');
    if (bookingSearchInput) {
        bookingSearchInput.addEventListener('input', (e) => {
            const query = e.target.value.toLowerCase();
            const filtered = window.allBookings.filter(b => 
                ((b.name || '').toLowerCase().includes(query)) || 
                ((b.email || '').toLowerCase().includes(query)) ||
                (b.order_id && b.order_id.toString().includes(query)) ||
                ((b.item_name || '').toLowerCase().includes(query))
            );
            renderBookings(filtered);
        });
    }

    const analyticsFilter = document.getElementById('analyticsTimeFilter');
    if (analyticsFilter) {
        analyticsFilter.addEventListener('change', () => {
            updateAnalyticsSummary(window.allBookings);
        });
    }

    // Database Backup Logic
    const backupBtn = document.getElementById('backupDbBtn');
    if (backupBtn) {
        backupBtn.addEventListener('click', async () => {
            const token = localStorage.getItem('admin_token');
            if (!token) return alert('Session expired. Please login again.');
            
            try {
                backupBtn.innerHTML = '<span>⏳</span> Preparing...';
                backupBtn.style.pointerEvents = 'none';
                
                const response = await fetch(`${BACKEND_URL}/api/admin/backup`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                
                if (!response.ok) {
                    throw new Error('Failed to download backup');
                }
                
                const blob = await response.blob();
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.style.display = 'none';
                a.href = url;
                // Get filename from Content-Disposition header if possible, else default
                const cd = response.headers.get('content-disposition');
                let filename = `havoc_backup_${new Date().toISOString().split('T')[0]}.db`;
                if (cd && cd.includes('filename=')) {
                    filename = cd.split('filename=')[1].replace(/"/g, '');
                }
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                window.URL.revokeObjectURL(url);
                document.body.removeChild(a);
                
                backupBtn.innerHTML = '<span>💾</span> Backup Data';
                backupBtn.style.pointerEvents = 'auto';
            } catch (err) {
                console.error(err);
                alert('Backup failed');
                backupBtn.innerHTML = '<span>💾</span> Backup Data';
                backupBtn.style.pointerEvents = 'auto';
            }
        });
    }

    // Inventory Report Initialization
    const inventoryTabBtn = document.querySelector('.nav-btn[data-target="tab-inventory-matrix"]');
    if (inventoryTabBtn) {
        inventoryTabBtn.addEventListener('click', () => {
            populateInventoryMonthDropdown();
            loadInventoryReport();
        });
    }

    const inventoryReportFilter = document.getElementById('inventoryReportFilter');
    if (inventoryReportFilter) {
        inventoryReportFilter.addEventListener('change', () => {
            loadInventoryReport();
        });
    }
});

// ==========================================
// PRODUCT OPTIONS - TOGGLE PILL SYSTEM
// ==========================================

const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAY_NAMES   = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const DEFAULT_TIME_SLOTS = ["11AM-11:30AM","11:30AM-12PM","12PM-12:30PM","12:30PM-1PM","2PM-2:30PM","2:30PM-3PM","3PM-3:30PM","3:30PM-4PM","4PM-4:30PM","4:30PM-5PM","5PM-5:30PM","5:30PM-6PM","6PM-6:30PM","6:30PM-7PM","7PM-7:30PM","7:30PM-8PM","8PM-8:30PM","8:30PM-9PM","9PM-9:30PM","9:30PM-10PM"];

// Returns array of { label: "September 01 (Tue)", isMonday: bool }
const getDatesForMonth = (monthOffset = 0) => {
    const now = new Date();
    const m = (now.getMonth() + monthOffset) % 12;
    const y = now.getFullYear() + Math.floor((now.getMonth() + monthOffset) / 12);
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const result = [];
    for (let i = 1; i <= daysInMonth; i++) {
        const dateObj = new Date(y, m, i);
        const dayName = DAY_NAMES[dateObj.getDay()];
        result.push({
            label: `${MONTH_NAMES[m]} ${String(i).padStart(2,'0')} (${dayName})`,
            isMonday: dateObj.getDay() === 1,
            isPast: dateObj < new Date(new Date().setHours(0,0,0,0))
        });
    }
    return result;
};

const getAllMasterDates = () => {
    const today = new Date();
    // Only include next month if automation has already generated it (day >= 15)
    return today.getDate() >= 15
        ? [...getDatesForMonth(0), ...getDatesForMonth(1)]
        : getDatesForMonth(0);
};

// Builds the initial default list — Mondays start OFF, all other days ON
const buildDefaultOptionsList = () => {
    const allDates = getAllMasterDates();
    const defaultDateEnabled = new Set(allDates.filter(d => !d.isMonday && !d.isPast).map(d => d.label));
    return [
        {
            name: "Select Date",
            allItems: allDates, // array of { label, isMonday, isPast }
            isDateOption: true,
        },
        {
            name: "Select Time Slot",
            allItems: DEFAULT_TIME_SLOTS.map(s => ({ label: s, isMonday: false, isPast: false })),
            isDateOption: false,
        }
    ];
};

window.currentOptionsList = [];
window.editingOptionIndex = -1;
window._toggleStates = {}; // { optionIndex: Set<label> } — only enabled labels

const parseOptionsFromDB = (jsonStr) => {
    try {
        const parsed = JSON.parse(jsonStr);
        if (!Array.isArray(parsed) || parsed.length === 0) return null;
        return parsed;
    } catch(e) { return null; }
};

const initOptionsFromDB = (jsonStr) => {
    const dbOpts = parseOptionsFromDB(jsonStr);
    window.currentOptionsList = buildDefaultOptionsList();
    window._toggleStates = {};
    window._slotExceptions = [];

    if (dbOpts) {
        const exceptionsOpt = dbOpts.find(o => o.name === "Exceptions");
        if (exceptionsOpt && exceptionsOpt.choices) {
            window._slotExceptions = [...exceptionsOpt.choices];
        }
    }

    window.currentOptionsList.forEach((opt, i) => {
        if (!dbOpts) {
            // Fresh product — Mondays OFF, past OFF, everything else ON
            window._toggleStates[i] = new Set(
                opt.allItems.filter(d => !d.isMonday && !d.isPast).map(d => d.label)
            );
        } else {
            // Find saved option by name
            const saved = dbOpts.find(o => o.name === opt.name);
            if (saved && saved.choices && saved.choices.length > 0) {
                // Detect format: new format has "(Tue)" style day names in labels
                const isNewFormat = saved.choices.some(c => /\(\w{3}\)/.test(c));
                const savedSet = new Set(saved.choices);
                const enabledSet = new Set();

                // Build a set of all month prefixes that are in the saved data
                // so we can tell which months are "new" and should default to ON
                const savedMonths = new Set();
                saved.choices.forEach(c => {
                    const monthMatch = c.match(/^(\w+)/);
                    if (monthMatch) savedMonths.add(monthMatch[1]);
                });

                opt.allItems.forEach(d => {
                    if (isNewFormat) {
                        if (savedSet.has(d.label)) {
                            // Exact match — was saved as ON
                            enabledSet.add(d.label);
                        } else {
                            // Check if this date's month was NEVER saved at all
                            // (i.e. it's a brand-new month not in the old saved data)
                            const monthMatch = d.label.match(/^(\w+)/);
                            const dateMonth = monthMatch ? monthMatch[1] : '';
                            if (!savedMonths.has(dateMonth) && !d.isMonday && !d.isPast) {
                                // New month — default to ON
                                enabledSet.add(d.label);
                            }
                        }
                    } else {
                        // Old format: match by prefix (no day name), but FORCE Mondays OFF
                        const prefix = d.label.replace(/ \(\w+\)$/, '');
                        if (savedSet.has(prefix) && !d.isMonday && !d.isPast) {
                            enabledSet.add(d.label);
                        } else {
                            // Check if this is a new month not covered by old format
                            const monthMatch = d.label.match(/^(\w+)/);
                            const dateMonth = monthMatch ? monthMatch[1] : '';
                            if (!savedMonths.has(dateMonth) && !d.isMonday && !d.isPast) {
                                enabledSet.add(d.label);
                            }
                        }
                    }
                });
                window._toggleStates[i] = enabledSet;
            } else {
                // Not in DB — default: Mondays OFF
                window._toggleStates[i] = new Set(
                    opt.allItems.filter(d => !d.isMonday && !d.isPast).map(d => d.label)
                );
            }
        }
    });
};

const serializeOptions = () => {
    const opts = window.currentOptionsList.map((opt, i) => ({
        name: opt.name,
        choices: [...(window._toggleStates[i] || new Set())]
    }));
    
    if (window._slotExceptions && window._slotExceptions.length > 0) {
        opts.push({
            name: "Exceptions",
            choices: window._slotExceptions
        });
    }
    return opts;
};

window.renderShopifyOptionsList = () => {
    const container = document.getElementById('shopifyOptionsListContainer');
    if (!container) return;

    container.innerHTML = window.currentOptionsList.map((opt, optIndex) => {
        const enabled = window._toggleStates[optIndex] || new Set();
        const total = opt.allItems.length;
        const onCount = enabled.size;
        const offCount = total - onCount;

        // Preview: exactly 3 pills on one row, then count
        const previewLabels = [...enabled].slice(0, 3);
        const previewHtml = previewLabels.map(c =>
            `<span style="background: rgba(255,255,255,0.08); color: #c4c4c8; padding: 0.2rem 0.6rem; border-radius: 6px; font-size: 0.78rem; border: 1px solid rgba(255,255,255,0.1); white-space: nowrap; flex-shrink: 0;">${c.replace(/ \(\w+\)$/, '')}</span>`
        ).join('') + (onCount > 3 ? `<span style="color: #52525b; font-size: 0.78rem; white-space: nowrap; flex-shrink: 0;">+${onCount - 3}</span>` : '');

        return `
        <div style="padding: 0.9rem 1.5rem; display: flex; align-items: center; gap: 1.25rem; border-bottom: 1px solid rgba(255,255,255,0.04);">
            <div style="flex-shrink: 0; width: 140px;">
                <div style="font-size: 0.9rem; color: #e4e4e7; font-weight: 500; margin-bottom: 2px;">${opt.name}</div>
                <div style="font-size: 0.75rem;">
                    <span style="color: #22c55e; font-weight: 500;">${onCount} on</span>
                    <span style="margin: 0 4px; color: #3f3f46;">·</span>
                    <span style="color: #ef4444; font-weight: 500;">${offCount} off</span>
                </div>
            </div>
            <div style="flex-grow: 1; display: flex; flex-wrap: nowrap; gap: 0.4rem; align-items: center; overflow: hidden; min-width: 0;">
                ${previewHtml}
            </div>
            <button type="button" onclick="openShopifyOptionModal(${optIndex})"
                style="flex-shrink: 0; padding: 0.4rem 1rem; border-radius: 6px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); color: #d4d4d8; font-size: 0.8rem; cursor: pointer; font-family: 'Outfit';"
                onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='rgba(255,255,255,0.06)'">
                Manage
            </button>
        </div>`;
    }).join('');
};

window.openShopifyOptionModal = (index) => {
    window.editingOptionIndex = index;
    const opt = window.currentOptionsList[index];
    document.getElementById('shopifyOptionName').value = opt.name;
    document.getElementById('shopifyModalTitle').textContent = `Edit: ${opt.name}`;
    document.getElementById('shopifyToggleLabel').textContent =
        opt.isDateOption ? 'Click a day to toggle it on/off. Mondays are closed by default.' : 'Click a slot to toggle it on/off.';
    renderShopifyToggleGrid();
    document.getElementById('shopifyOptionModal').style.display = 'flex';
};

window.closeShopifyOptionModal = () => {
    document.getElementById('shopifyOptionModal').style.display = 'none';
};

window.renderShopifyToggleGrid = () => {
    const grid = document.getElementById('shopifyToggleGrid');
    if (!grid) return;

    const index = window.editingOptionIndex;
    const opt = window.currentOptionsList[index];
    const enabled = window._toggleStates[index] || new Set();

    if (opt.isDateOption) {
        // Week-based calendar grid for dates
        // Group by week rows. Each row = one week line
        // Start by finding which months we have
        let html = '';
        let currentMonth = '';

        opt.allItems.forEach(item => {
            const dayMatch = item.label.match(/\((\w+)\)/);
            const dayName = dayMatch ? dayMatch[1] : '';
            const monthPart = item.label.replace(/ \d+ \(\w+\)$/, '');

            if (monthPart !== currentMonth) {
                currentMonth = monthPart;
                html += `<div style="width: 100%; margin: 0.5rem 0 0.25rem; font-size: 0.8rem; font-weight: 600; color: #71717a; text-transform: uppercase; letter-spacing: 0.05em;">${monthPart}</div>`;
            }

            const isOn = enabled.has(item.label);
            const isMon = item.isMonday;
            const isPast = item.isPast;

            let bg, border, color, textDecor;
            if (isPast) {
                bg = '#f5f5f5'; border = '#e4e4e7'; color = '#d4d4d8'; textDecor = 'none';
            } else if (isOn) {
                bg = 'rgba(34,197,94,0.12)'; border = '#22c55e'; color = '#16a34a'; textDecor = 'none';
            } else {
                bg = '#f9f9f9'; border = '#e4e4e7'; color = '#a1a1aa'; textDecor = 'line-through';
            }

            const escapedLabel = item.label.replace(/'/g, "\\'");
            const dayNum = item.label.match(/\d+/)?.[0] || '';

            html += `<button type="button" 
                ${isPast ? 'disabled' : `onclick="toggleItem(${index}, '${escapedLabel}')"`}
                title="${item.label}"
                style="
                    display: flex; flex-direction: column; align-items: center; justify-content: center;
                    width: 64px; height: 52px; border-radius: 8px; cursor: ${isPast ? 'default' : 'pointer'};
                    transition: all 0.12s; font-family: 'Outfit'; border: 1.5px solid ${border};
                    background: ${bg}; color: ${color}; text-decoration: ${textDecor};
                    opacity: ${isPast ? '0.4' : '1'};
                ">
                <span style="font-size: 0.72rem; font-weight: 500; line-height: 1;">${dayName}</span>
                <span style="font-size: 1rem; font-weight: 600; line-height: 1.4;">${dayNum}</span>
            </button>`;
        });

        grid.innerHTML = html;
    } else {
        // Time slot pills with add/delete support
        const slotPills = opt.allItems.map(item => {
            const isOn = enabled.has(item.label);
            const escaped = item.label.replace(/'/g, "\\'");
            return `<div style="position: relative; display: inline-flex; align-items: center;">
                <button type="button"
                    onclick="toggleItem(${index}, '${escaped}')"
                    style="
                        padding: 0.45rem 2rem 0.45rem 1rem; border-radius: 20px; font-size: 0.88rem;
                        cursor: pointer; transition: all 0.12s; font-family: 'Outfit';
                        border: 1.5px solid ${isOn ? '#22c55e' : '#e4e4e7'};
                        background: ${isOn ? 'rgba(34,197,94,0.1)' : '#f9f9f9'};
                        color: ${isOn ? '#16a34a' : '#a1a1aa'};
                        text-decoration: ${isOn ? 'none' : 'line-through'};
                    ">${item.label}</button>
                <button type="button"
                    onclick="deleteSlotItem(${index}, '${escaped}')"
                    title="Remove slot"
                    style="
                        position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
                        width: 16px; height: 16px; border-radius: 50%; border: none;
                        background: rgba(0,0,0,0.12); color: #666; font-size: 0.7rem; cursor: pointer;
                        display: flex; align-items: center; justify-content: center; line-height: 1; padding: 0;
                    ">✕</button>
            </div>`;
        }).join('');

        grid.innerHTML = slotPills + `
            <div style="width: 100%; margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px solid #f0f0f0; display: flex; gap: 0.5rem; align-items: center;">
                <input type="text" id="newSlotInput" placeholder="e.g. 2PM-2:30PM"
                    style="flex: 1; padding: 0.5rem 0.9rem; border: 1.5px solid #e4e4e7; border-radius: 20px; font-family: 'Outfit'; font-size: 0.88rem; outline: none; color: #111;"
                    onfocus="this.style.borderColor='#22c55e'" onblur="this.style.borderColor='#e4e4e7'"
                    onkeydown="if(event.key==='Enter'){event.preventDefault();addSlotItem(${index});}">
                <button type="button" onclick="addSlotItem(${index})"
                    style="padding: 0.5rem 1rem; border-radius: 20px; border: 1.5px solid #22c55e; background: rgba(34,197,94,0.1); color: #16a34a; font-size: 0.85rem; cursor: pointer; font-family: 'Outfit'; white-space: nowrap;">
                    + Add slot
                </button>
            </div>`;
    }
};

window.toggleItem = (optIndex, itemLabel) => {
    const enabled = window._toggleStates[optIndex] || new Set();
    if (enabled.has(itemLabel)) {
        enabled.delete(itemLabel);
    } else {
        enabled.add(itemLabel);
    }
    window._toggleStates[optIndex] = enabled;
    renderShopifyToggleGrid();
};

window.deleteSlotItem = (optIndex, itemLabel) => {
    const opt = window.currentOptionsList[optIndex];
    opt.allItems = opt.allItems.filter(d => d.label !== itemLabel);
    const enabled = window._toggleStates[optIndex] || new Set();
    enabled.delete(itemLabel);
    window._toggleStates[optIndex] = enabled;
    renderShopifyToggleGrid();
};

window.addSlotItem = (optIndex) => {
    const input = document.getElementById('newSlotInput');
    const val = input ? input.value.trim() : '';
    if (!val) return;
    const opt = window.currentOptionsList[optIndex];
    // Don't add duplicates
    if (opt.allItems.some(d => d.label === val)) {
        input.value = '';
        return;
    }
    opt.allItems.push({ label: val, isMonday: false, isPast: false });
    const enabled = window._toggleStates[optIndex] || new Set();
    enabled.add(val); // new slots start enabled
    window._toggleStates[optIndex] = enabled;
    input.value = '';
    renderShopifyToggleGrid();
};

window.setAllToggles = (on) => {
    const index = window.editingOptionIndex;
    const opt = window.currentOptionsList[index];
    if (on) {
        // Enable all non-past items (but keep Mondays disabled unless explicitly enabling all)
        window._toggleStates[index] = new Set(opt.allItems.filter(d => !d.isPast).map(d => d.label));
    } else {
        window._toggleStates[index] = new Set();
    }
    renderShopifyToggleGrid();
};

window.saveShopifyOption = () => {
    const serialized = serializeOptions();
    document.getElementById('productOptionsData').value = JSON.stringify(serialized);
    renderShopifyOptionsList();
    if(window.populateExceptionDropdowns) window.populateExceptionDropdowns();
    closeShopifyOptionModal();
};

window.initShopifyOptions = (optsJsonStr) => {
    initOptionsFromDB(optsJsonStr);
    document.getElementById('productOptionsData').value = JSON.stringify(serializeOptions());
    renderShopifyOptionsList();
    if(window.populateExceptionDropdowns) window.populateExceptionDropdowns();
    if(window.renderSlotExceptionsList) window.renderSlotExceptionsList();
};
window.renderSlotExceptionsList = () => {
    const list = document.getElementById('slotExceptionsList');
    if (!list) return;
    
    if (!window._slotExceptions || window._slotExceptions.length === 0) {
        list.innerHTML = '<span style="font-size: 0.8rem; color: var(--muted);">No exceptions added.</span>';
        return;
    }
    
    list.innerHTML = window._slotExceptions.map((ex, i) => {
        const parts = ex.split('|');
        const date = parts[0];
        const slot = parts[1];
        return `
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 0.6rem 1rem; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 6px;">
            <div style="font-size: 0.85rem; color: #fff;">
                <span style="color: var(--gold); font-weight: 500;">${date}</span> &mdash; ${slot}
            </div>
            <button type="button" onclick="removeSlotException(${i})" style="background: transparent; border: none; color: var(--red); font-size: 1.1rem; cursor: pointer; display: flex; align-items: center; justify-content: center; height: 24px; width: 24px;">✕</button>
        </div>
        `;
    }).join('');
};

window.populateExceptionDropdowns = () => {
    const dateSelect = document.getElementById('exceptionDateSelect');
    const slotSelect = document.getElementById('exceptionSlotSelect');
    if (!dateSelect || !slotSelect) return;
    
    const datesState = window._toggleStates[0] || new Set();
    const slotsState = window._toggleStates[1] || new Set();
    
    dateSelect.innerHTML = [...datesState].map(d => `<option value="${d}">${d}</option>`).join('');
    slotSelect.innerHTML = [...slotsState].map(s => `<option value="${s}">${s}</option>`).join('');
};

window.addSlotException = () => {
    const dateVal = document.getElementById('exceptionDateSelect').value;
    const slotVal = document.getElementById('exceptionSlotSelect').value;
    if (!dateVal || !slotVal) return alert('Select both a date and a slot.');
    
    const exStr = `${dateVal}|${slotVal}`;
    if (!window._slotExceptions) window._slotExceptions = [];
    if (window._slotExceptions.includes(exStr)) return alert('This exception is already added.');
    
    window._slotExceptions.push(exStr);
    window.renderSlotExceptionsList();
    document.getElementById('productOptionsData').value = JSON.stringify(serializeOptions());
};

window.removeSlotException = (index) => {
    if (!window._slotExceptions) return;
    window._slotExceptions.splice(index, 1);
    window.renderSlotExceptionsList();
    document.getElementById('productOptionsData').value = JSON.stringify(serializeOptions());
};

// --- Newsletter Management ---

async function loadNewsletterSubscribers() {
    try {
        const response = await fetch('/api/admin/newsletter-subscribers', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        
        if (!response.ok) {
            if (response.status === 401 || response.status === 403) {
                logout();
                return;
            }
            throw new Error('Failed to fetch subscribers');
        }
        
        const data = await response.json();
        const tbody = document.getElementById('newsletter-table-body');
        const countSpan = document.getElementById('newsletter-total-count');
        
        tbody.innerHTML = '';
        
        if (data.subscribers && data.subscribers.length > 0) {
            countSpan.textContent = data.subscribers.length;
            
            data.subscribers.forEach((sub, index) => {
                const tr = document.createElement('tr');
                const date = new Date(sub.subscribed_at).toLocaleString();
                
                tr.innerHTML = `
                    <td>${index + 1}</td>
                    <td>${sub.email}</td>
                    <td>${date}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            countSpan.textContent = '0';
            tbody.innerHTML = '<tr><td colspan="3" style="text-align: center;">No subscribers found</td></tr>';
        }
        
    } catch (error) {
        console.error('Error loading newsletter subscribers:', error);
        alert('Failed to load newsletter subscribers.');
    }
}

// Export Newsletter Subscribers to CSV
document.getElementById('exportNewsletterBtn')?.addEventListener('click', async () => {
    try {
        const response = await fetch('/api/admin/newsletter-subscribers', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        
        if (!response.ok) throw new Error('Failed to fetch data for export');
        
        const data = await response.json();
        if (!data.subscribers || data.subscribers.length === 0) {
            alert('No subscribers to export.');
            return;
        }

        let csvContent = "data:text/csv;charset=utf-8,";
        csvContent += "ID,Email,Subscribed At\n"; // Header row
        
        data.subscribers.forEach(sub => {
            const row = `${sub.id},${sub.email},${sub.subscribed_at}`;
            csvContent += row + "\n";
        });
        
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `newsletter_subscribers_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
    } catch (error) {
        console.error('Export error:', error);
        alert('Failed to export subscribers.');
    }
});

// Handle Compose Email Form
document.getElementById('newsletter-compose-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const subject = document.getElementById('newsletter-subject').value;
    const body = document.getElementById('newsletter-body').value;
    const btn = document.getElementById('sendNewsletterBtn');
    
    if(!confirm('Are you sure you want to send this email to ALL subscribers?')) return;
    
    const originalText = btn.innerHTML;
    btn.innerHTML = '<span class="icon">⏳</span> Sending...';
    btn.disabled = true;
    
    try {
        const response = await fetch('/api/admin/newsletter-send', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ subject, body })
        });
        
        const result = await response.json();
        
        if (response.ok && result.success) {
            alert(`Success: ${result.message}`);
            document.getElementById('newsletter-compose-form').reset();
        } else {
            alert(`Error: ${result.error || 'Failed to send bulk email'}`);
        }
    } catch (error) {
        console.error('Error sending newsletter:', error);
        alert('An unexpected error occurred while sending the email.');
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
});
document.querySelector('.nav-btn[data-target="tab-newsletter"]')?.addEventListener('click', () => {
    loadNewsletterSubscribers();
});

// ==========================================
// SETTINGS & FEATURE SWITCHES
// ==========================================
async function loadSettings() {
    loadAdminNotificationPhones();
    try {
        const res = await fetch(BACKEND_URL + "/api/settings/payment", {
            headers: { "Authorization": `Bearer ${token}` }
        });
        if (res.ok) {
            const data = await res.json();
            document.getElementById("toggle-payment-cod").checked = data.cod;
            document.getElementById("toggle-payment-upi").checked = data.upi;
        }
    } catch (e) {
        console.error("Failed to load payment settings", e);
    }

    try {
        const res = await fetch(BACKEND_URL + "/api/settings/features");
        if (res.ok) {
            const data = await res.json();
            const isBandEnabled = data.band_inventory_enabled !== false;
            const isPayLinkEnabled = data.desk_payment_link_enabled !== false;
            const isAdvanceEnabled = data.advance_notifications_enabled !== false;

            const bandToggle = document.getElementById("toggle-feature-bands");
            if (bandToggle) bandToggle.checked = isBandEnabled;
            applyBandInventoryFeatureVisibility(isBandEnabled);

            const payLinkToggle = document.getElementById("toggle-feature-desk-paylink");
            if (payLinkToggle) payLinkToggle.checked = isPayLinkEnabled;
            applyDeskPaymentLinkFeatureVisibility(isPayLinkEnabled);

            const advanceToggle = document.getElementById("toggle-feature-advance-notifications");
            if (advanceToggle) advanceToggle.checked = isAdvanceEnabled;
        }
    } catch (e) {
        console.error("Failed to load feature settings", e);
    }
}

function applyDeskPaymentLinkFeatureVisibility(isEnabled) {
    window._deskPaymentLinkEnabled = isEnabled;
    const payLinkRow = document.getElementById('deskPayLinkRow');
    if (payLinkRow) {
        payLinkRow.style.display = isEnabled ? 'flex' : 'none';
    }
    const payLinkBanner = document.getElementById('deskPayLinkBanner');
    if (payLinkBanner && !isEnabled) {
        payLinkBanner.style.display = 'none';
    }
}

function applyBandInventoryFeatureVisibility(isEnabled) {
    const navBtn = document.getElementById('nav-band-inventory');
    if (navBtn) {
        navBtn.style.display = isEnabled ? 'flex' : 'none';
    }

    // Handout buttons in desk check-in
    document.querySelectorAll('.band-handout-section').forEach(el => {
        el.style.display = isEnabled ? 'flex' : 'none';
    });
}

// Check feature flag on initial admin dashboard load
(async function initFeatureSwitches() {
    try {
        const res = await fetch(BACKEND_URL + "/api/settings/features");
        if (res.ok) {
            const data = await res.json();
            applyBandInventoryFeatureVisibility(data.band_inventory_enabled !== false);
            applyDeskPaymentLinkFeatureVisibility(data.desk_payment_link_enabled !== false);
        }
    } catch (e) {}
})();

window.saveFeatureSettings = async () => {
    const btn = document.getElementById("saveFeatureSettingsBtn");
    const origText = btn ? btn.textContent : "Save Feature Switches";
    if (btn) {
        btn.textContent = "Saving...";
        btn.disabled = true;
    }

    const band_inventory_enabled = document.getElementById("toggle-feature-bands")?.checked;
    const desk_payment_link_enabled = document.getElementById("toggle-feature-desk-paylink")?.checked;
    const advance_notifications_enabled = document.getElementById("toggle-feature-advance-notifications")?.checked;

    try {
        const res = await fetchAuth('/api/admin/settings/features', {
            method: 'POST',
            body: JSON.stringify({ band_inventory_enabled, desk_payment_link_enabled, advance_notifications_enabled })
        });
        const data = await res.json();
        if (res.ok && data.success) {
            applyBandInventoryFeatureVisibility(band_inventory_enabled);
            applyDeskPaymentLinkFeatureVisibility(desk_payment_link_enabled);
            alert("Feature settings saved successfully!");
        } else {
            alert(data.error || "Failed to update feature settings.");
        }
    } catch (err) {
        console.error(err);
        alert("Server error saving feature settings.");
    } finally {
        if (btn) {
            btn.textContent = origText;
            btn.disabled = false;
        }
    }
};

document.getElementById('nav-block-slots')?.addEventListener('click', () => {
    if (typeof initBlockSlotForm === 'function') initBlockSlotForm();
    if (typeof loadBlockedSlotsList === 'function') loadBlockedSlotsList();
});

document.querySelector('.nav-btn[data-target="tab-availability"]')?.addEventListener('click', () => {
    if (typeof loadAvailability === 'function') loadAvailability();
});

document.querySelector('.nav-btn[data-target="tab-settings"]')?.addEventListener('click', () => {
    loadSettings();
});

document.getElementById("savePaymentSettingsBtn")?.addEventListener("click", async (e) => {
    const btn = e.target;
    btn.textContent = "Saving...";
    btn.disabled = true;
    
    const cod = document.getElementById("toggle-payment-cod").checked;
    const upi = document.getElementById("toggle-payment-upi").checked;
    
    try {
        const res = await fetch(BACKEND_URL + "/api/admin/settings/payment", {
            method: "POST",
            headers: { 
                "Content-Type": "application/json",
                "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify({ cod, upi })
        });
        
        if (res.ok) {
            alert("Settings saved successfully!");
        } else {
            const data = await res.json();
            alert("Error: " + (data.error || "Failed to save settings"));
        }
    } catch (err) {
        console.error(err);
        alert("Failed to save settings.");
    } finally {
        btn.textContent = "Save Settings";
        btn.disabled = false;
    }
});

// ==========================================
// PAYMENT LINKS UI CONTROLLERS (PAGE & MODAL)
// ==========================================

let activeGeneratedPayUrl = '';
let activeGeneratedPayPhone = '';
let activeGeneratedPayAmount = '';
let activeGeneratedPayDesc = '';

// Dedicated Page Handlers
window.submitCreatePaymentLinkPage = async (e) => {
    e.preventDefault();
    const amountInput = document.getElementById('plPageAmount');
    const amount = amountInput ? amountInput.value : '';
    const name = document.getElementById('plPageName')?.value?.trim() || '';
    const rawPhone = document.getElementById('plPagePhone')?.value?.trim() || '';
    const countryCode = document.getElementById('plPageCountryCode')?.value || '+91';
    const email = document.getElementById('plPageEmail')?.value?.trim() || '';
    const desc = document.getElementById('plPageDesc')?.value?.trim() || '';

    if (!amount || parseFloat(amount) <= 0) {
        alert('Please enter a valid amount.');
        return;
    }

    if (!rawPhone) {
        alert('Please enter the customer phone / WhatsApp number.');
        document.getElementById('plPagePhone')?.focus();
        return;
    }

    // Standardize phone with country code
    const cleanDigits = rawPhone.replace(/\D/g, '');
    let finalPhone = rawPhone;
    if (cleanDigits.length === 10) {
        finalPhone = `${countryCode} ${cleanDigits}`;
    } else if (!rawPhone.startsWith('+')) {
        finalPhone = `${countryCode} ${rawPhone}`;
    }

    const btn = document.getElementById('plPageSubmitBtn');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span>Creating Link...</span>';
    }

    try {
        const res = await fetchAuth('/api/admin/payment-links', {
            method: 'POST',
            body: JSON.stringify({
                amount,
                customer_name: name,
                customer_phone: finalPhone,
                customer_email: email,
                description: desc
            })
        });

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || 'Failed to create payment link');
        }

        activeGeneratedPayUrl = data.pay_url;
        activeGeneratedPayPhone = data.customer_phone || finalPhone;
        activeGeneratedPayAmount = data.amount;
        activeGeneratedPayDesc = data.description || 'Havoc Sim Podium Experience';

        const urlInput = document.getElementById('plPageGeneratedUrl');
        if (urlInput) urlInput.value = data.pay_url;

        const successBox = document.getElementById('plPageSuccessBox');
        if (successBox) successBox.style.display = 'block';

        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span>Generate Another Link</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>';
        }

        // Refresh list immediately so the new link appears on the right
        loadPaymentLinksPageHistory();

    } catch (err) {
        console.error('Payment link creation error:', err);
        alert('Error: ' + err.message);
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span>Generate Link</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>';
        }
    }
};

window.copyPaymentLinkPage = () => {
    const input = document.getElementById('plPageGeneratedUrl');
    if (input && input.value) {
        navigator.clipboard.writeText(input.value).then(() => {
            const copyBtn = document.getElementById('plPageCopyBtn');
            if (copyBtn) {
                copyBtn.textContent = '✓ Copied!';
                setTimeout(() => { copyBtn.textContent = '📋 Copy Link'; }, 2000);
            }
        });
    }
};

window.shareOnWhatsAppPage = () => {
    if (!activeGeneratedPayUrl) return;
    const cleanDigits = (activeGeneratedPayPhone || '').replace(/\D/g, '');
    let phoneParam = cleanDigits;
    if (cleanDigits.length === 10) {
        phoneParam = `91${cleanDigits}`;
    }
    const purposeLine = activeGeneratedPayDesc ? `Purpose: ${activeGeneratedPayDesc}\n` : '';
    const msg = `Hi! Here is your secure payment link for Havoc Sim Podium:
Amount: ₹${parseFloat(activeGeneratedPayAmount || 0).toFixed(2)}
${purposeLine}
Click here to complete payment online:
${activeGeneratedPayUrl}`;

    const waUrl = phoneParam 
        ? `https://wa.me/${phoneParam}?text=${encodeURIComponent(msg)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, '_blank');
};

window._cachedPaymentLinks = [];

window.loadPaymentLinksPageHistory = async () => {
    const list = document.getElementById('plPageHistoryList');
    if (!list) return;
    list.innerHTML = '<div style="color: var(--muted); text-align: center; padding: 2.5rem 0;">Loading payment links...</div>';

    try {
        const res = await fetchAuth('/api/admin/payment-links');
        const links = await res.json();
        window._cachedPaymentLinks = Array.isArray(links) ? links : [];
        window.renderPaymentLinksPageHistory();
    } catch (err) {
        list.innerHTML = '<div style="color: #ef4444; text-align: center; padding: 2rem 0;">Failed to load payment links.</div>';
    }
};

window.renderPaymentLinksPageHistory = () => {
    const list = document.getElementById('plPageHistoryList');
    if (!list) return;
    const allLinks = window._cachedPaymentLinks || [];
    if (!allLinks.length) {
        list.innerHTML = '<div style="color: var(--muted); text-align: center; padding: 2.5rem 0;">No payment links created yet. Fill the details on the left to generate one.</div>';
        return;
    }

    const q = (document.getElementById('plFilterSearch')?.value || '').trim().toLowerCase();
    const statusFilter = (document.getElementById('plFilterStatus')?.value || 'ALL').toUpperCase();
    const sortBy = document.getElementById('plFilterSort')?.value || 'newest';

    let links = allLinks.filter(pl => {
        if (statusFilter !== 'ALL' && (pl.status || '').toUpperCase() !== statusFilter) return false;
        if (q) {
            const hay = `${pl.customer_name || ''} ${pl.customer_phone || ''} ${pl.link_id || ''} ${pl.icici_txn_id || ''} ${pl.description || ''} ${pl.amount || ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    links.sort((a, b) => {
        if (sortBy === 'oldest') return new Date(a.created_at || 0) - new Date(b.created_at || 0);
        if (sortBy === 'amount_desc') return (parseFloat(b.amount) || 0) - (parseFloat(a.amount) || 0);
        if (sortBy === 'amount_asc') return (parseFloat(a.amount) || 0) - (parseFloat(b.amount) || 0);
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });

    if (!links.length) {
        list.innerHTML = '<div style="color: var(--muted); text-align: center; padding: 2rem 0;">No payment links match your filters.</div>';
        return;
    }

    try {

        let html = '';
        links.forEach(pl => {
            const isPaid = pl.status === 'PAID';
            const statusColor = isPaid ? '#22c55e' : (pl.status === 'FAILED' ? '#ef4444' : '#f59e0b');
            const statusBg = isPaid ? 'rgba(34,197,94,0.12)' : (pl.status === 'FAILED' ? 'rgba(239,68,68,0.12)' : 'rgba(245,158,11,0.12)');
            const createdDate = pl.created_at ? new Date(pl.created_at).toLocaleDateString('en-IN', {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}) : '-';
            const isProd = window.location.hostname !== 'localhost';
            const base = isProd ? 'https://www.havocsim.in' : window.location.origin;
            const fullUrl = `${base}/pay.html?id=${pl.link_id}`;
            const cleanPhone = (pl.customer_phone || '').replace(/\D/g, '');
            const phoneParam = cleanPhone.length === 10 ? `91${cleanPhone}` : (cleanPhone || '');
            const waTarget = phoneParam ? `https://wa.me/${phoneParam}` : 'https://api.whatsapp.com/send';

            html += `
                <div style="background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 12px; padding: 1rem 1.2rem; display: flex; justify-content: space-between; align-items: center; gap: 1rem;">
                    <div>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span style="font-weight: 700; color: #fff; font-size: 1.15rem;">₹${parseFloat(pl.amount).toFixed(2)}</span>
                            <span style="background: ${statusBg}; color: ${statusColor}; border-radius: 12px; font-size: 0.72rem; font-weight: 700; padding: 2px 9px;">${pl.status}</span>
                        </div>
                        <div style="font-size: 0.85rem; color: #fff; margin-top: 4px;">
                            ${pl.customer_name ? `<strong>${pl.customer_name}</strong> • ` : ''}<span style="color: var(--muted);">${pl.customer_phone || 'No phone'}</span>
                        </div>
                        <div style="font-size: 0.78rem; color: #aaa; margin-top: 2px;">
                            ${pl.description ? `<span style="color: var(--gold);">${pl.description}</span> • ` : ''}<span style="color: var(--muted);">#${pl.link_id}</span> • ${createdDate}
                        </div>
                        ${pl.icici_txn_id ? `
                        <div style="font-size: 0.75rem; color: var(--gold); margin-top: 4px; font-family: monospace;">
                            Txn ID: <strong style="color: #fff; user-select: all;">${pl.icici_txn_id}</strong>
                        </div>` : ''}
                        ${pl.refund_id ? `
                        <div style="font-size: 0.75rem; color: #ef4444; margin-top: 2px; font-family: monospace;">
                            Refund Txn ID: <strong style="color: #ef4444; user-select: all;">${pl.refund_id}</strong>
                        </div>` : ''}
                    </div>
                    <div style="display: flex; gap: 8px; flex-shrink: 0;">
                        <button class="btn" onclick="navigator.clipboard.writeText('${fullUrl}').then(() => alert('Link copied to clipboard!'))" style="background: rgba(255,255,255,0.08); color: #fff; border: 1px solid var(--border); font-size: 0.82rem; padding: 0.45rem 0.85rem; border-radius: 8px; cursor: pointer;">📋 Copy</button>
                        <a href="${waTarget}?text=${encodeURIComponent(`Hi! Here is your payment link for Havoc Sim Podium: ₹${parseFloat(pl.amount).toFixed(2)}\n${fullUrl}`)}" target="_blank" style="padding: 0.45rem 0.85rem; background: rgba(37,211,102,0.15); color: #25D366; border: 1px solid rgba(37,211,102,0.3); border-radius: 8px; text-decoration: none; font-size: 0.82rem; font-weight: 600; display: flex; align-items: center; gap: 4px;">💬 WhatsApp</a>
                        <a href="${fullUrl}" target="_blank" style="padding: 0.45rem 0.85rem; background: rgba(229,184,105,0.15); color: var(--gold); border: 1px solid rgba(229,184,105,0.3); border-radius: 8px; text-decoration: none; font-size: 0.82rem; font-weight: 600;">Open ↗</a>
                        ${(isPaid && pl.icici_txn_id) ? `<button type="button" onclick="refundPaymentLink('${pl.link_id}', '${parseFloat(pl.amount).toFixed(2)}', '${pl.icici_txn_id}')" style="padding: 0.45rem 0.85rem; background: rgba(239,68,68,0.12); color: #ef4444; border: 1px solid rgba(239,68,68,0.35); border-radius: 8px; font-size: 0.82rem; font-weight: 700; cursor: pointer;">↩️ Refund</button>` : ''}
                        ${!isPaid && pl.status !== 'REFUNDED' ? `<button type="button" onclick="deletePaymentLink('${pl.link_id}')" style="padding: 0.45rem 0.85rem; background: rgba(239,68,68,0.12); color: #ef4444; border: 1px solid rgba(239,68,68,0.35); border-radius: 8px; font-size: 0.82rem; font-weight: 700; cursor: pointer;">🗑️ Delete</button>` : ''}
                    </div>
                </div>
            `;
        });

        list.innerHTML = html;
    } catch (e) {
        console.error('Load history error:', e);
        list.innerHTML = '<div style="color: #ef4444; text-align: center; padding: 2.5rem 0;">Error loading payment links.</div>';
    }
};

// Wire up sidebar tab click listener to automatically load history
document.getElementById('nav-payment-links')?.addEventListener('click', () => {
    window.loadPaymentLinksPageHistory();
});




// Initial boot for Block Slots
if (typeof initBlockSlotForm === 'function') initBlockSlotForm();
if (typeof loadBlockedSlotsList === 'function') loadBlockedSlotsList(); // Initial boot for Block Slots

// ==========================================
// DESK CUSTOMER CHECK-IN & OTP VERIFICATION
// ==========================================

let currentDeskCustomer = null;

window.openDeskOtpModal = () => {
    const modal = document.getElementById('deskOtpModal');
    if (!modal) return;
    
    // Reset steps
    document.getElementById('deskOtpStep1').style.display = 'block';
    document.getElementById('deskOtpStep2').style.display = 'none';
    document.getElementById('deskOtpStep3').style.display = 'none';
    
    document.getElementById('deskCustomerPhone').value = '';
    document.getElementById('deskLookupResult').style.display = 'none';
    document.getElementById('deskOtpError1').style.display = 'none';
    document.getElementById('deskOtpError2').style.display = 'none';
    document.getElementById('deskOtpInput').value = '';

    // NEVER show Send OTP first - only "Verify Customer Number"
    const sendBtn = document.getElementById('deskSendOtpBtn');
    if (sendBtn) sendBtn.style.display = 'none';

    currentDeskCustomer = null;
    modal.style.display = 'flex';

    // Reset when user edits phone or changes country code
    const phoneInput = document.getElementById('deskCustomerPhone');
    const ccSelect = document.getElementById('deskCustomerCountryCode');
    const resetLookupState = () => {
        document.getElementById('deskLookupResult').style.display = 'none';
        document.getElementById('deskOtpError1').style.display = 'none';
        const confirmBtn = document.getElementById('deskConfirmCheckInBtn');
        if (confirmBtn) confirmBtn.style.display = 'none';
        const sendBtn = document.getElementById('deskSendOtpBtn');
        if (sendBtn) sendBtn.style.display = 'none';
        currentDeskCustomer = null;
    };
    if (phoneInput && !phoneInput._hasResetListener) {
        phoneInput.addEventListener('input', resetLookupState);
        phoneInput._hasResetListener = true;
    }
    if (ccSelect && !ccSelect._hasResetListener) {
        ccSelect.addEventListener('change', resetLookupState);
        ccSelect._hasResetListener = true;
    }

    phoneInput?.focus();
};

window.closeDeskOtpModal = () => {
    window.stopDeskPaymentPolling();
    const modal = document.getElementById('deskOtpModal');
    if (modal) modal.style.display = 'none';
    currentDeskCustomer = null;
    window._deskUnpaidDue = 0;
    window._deskUnpaidOrderIds = [];
    window._activeDeskPayUrl = null;
    window._activeDeskPayPhone = null;
    window._activeDeskPayAmount = null;
    window._activeDeskPayLinkId = null;
    window._activeDeskPayLinkPaid = false;
    const payLinkBanner = document.getElementById('deskPayLinkBanner');
    if (payLinkBanner) payLinkBanner.style.display = 'none';
    const paymentBox = document.getElementById('deskPaymentCollectionBox');
    if (paymentBox) paymentBox.style.display = 'none';
    const txnInput = document.getElementById('deskTxnRefInput');
    const amtInput = document.getElementById('deskAmountCollectedInput');
    if (txnInput) {
        txnInput.value = '';
        txnInput.placeholder = 'e.g. UPI Ref / Cash / Card TN';
    }
    if (amtInput) {
        amtInput.value = '';
        amtInput.placeholder = '0.00';
    }
};

window.backToStep1 = () => {
    window.stopDeskPaymentPolling();
    document.getElementById('deskOtpStep1').style.display = 'block';
    document.getElementById('deskOtpStep2').style.display = 'none';
    document.getElementById('deskOtpStep3').style.display = 'none';
    window._deskUnpaidDue = 0;
    window._deskUnpaidOrderIds = [];
    window._activeDeskPayUrl = null;
    window._activeDeskPayPhone = null;
    window._activeDeskPayAmount = null;
    window._activeDeskPayLinkId = null;
    window._activeDeskPayLinkPaid = false;
    const payLinkBanner = document.getElementById('deskPayLinkBanner');
    if (payLinkBanner) payLinkBanner.style.display = 'none';
    const paymentBox = document.getElementById('deskPaymentCollectionBox');
    if (paymentBox) paymentBox.style.display = 'none';
    const txnInput = document.getElementById('deskTxnRefInput');
    const amtInput = document.getElementById('deskAmountCollectedInput');
    if (txnInput) {
        txnInput.value = '';
        txnInput.placeholder = 'e.g. UPI Ref / Cash / Card TN';
    }
    if (amtInput) {
        amtInput.value = '';
        amtInput.placeholder = '0.00';
    }
};

window.lookupCustomerBookings = async () => {
    const phoneInput = document.getElementById('deskCustomerPhone');
    const countryCodeSelect = document.getElementById('deskCustomerCountryCode');
    const countryCode = (countryCodeSelect?.value || '+91').trim();
    const errorDiv = document.getElementById('deskOtpError1');
    const resultDiv = document.getElementById('deskLookupResult');
    const confirmBtn = document.getElementById('deskConfirmCheckInBtn');
    const phone = (phoneInput.value || '').trim();

    errorDiv.style.display = 'none';
    resultDiv.style.display = 'none';
    if (confirmBtn) confirmBtn.style.display = 'none';

    if (!phone || phone.length < 5) {
        errorDiv.textContent = 'Please enter a valid customer phone number.';
        errorDiv.style.display = 'block';
        return;
    }

    const dueSessions = (window._deskLookupBookings || []).filter(b => (parseFloat(b.amount_due) || 0) > 0.01);
    if (dueSessions.length > 0) {
        const totalDue = dueSessions.reduce((s, b) => s + (parseFloat(b.amount_due) || 0), 0);
        const msg = `⚠️ Payment Due: ₹${totalDue.toFixed(2)} is pending on this booking. Please collect or clear the due amount first before checking in and issuing bands.`;
        errorDiv.textContent = msg;
        errorDiv.style.display = 'block';
        alert(msg);
        return;
    }

    const btn = document.getElementById('deskLookupBtn');
    const origText = btn.innerHTML;
    btn.innerHTML = 'Verifying with Database...';
    btn.disabled = true;

    try {
        const res = await fetchAuth('/api/admin/verify/lookup', {
            method: 'POST',
            body: JSON.stringify({ phone, country_code: countryCode })
        });
        const data = await res.json();

        if (!res.ok) {
            errorDiv.textContent = data.error || 'No active bookings found for today.';
            errorDiv.style.display = 'block';
            return;
        }

        currentDeskCustomer = data;

        // Render preview of matched sessions strictly for TODAY
        let previewHtml = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.8rem; border-bottom: 1px solid rgba(255,255,255,0.08); padding-bottom: 0.5rem;">
                <div>
                    <div style="font-weight: 800; color: #fff; font-size: 1.05rem;">👤 ${data.customer_name}</div>
                    <div style="font-size: 0.75rem; color: #10B981; font-weight: 700;">✓ Customer Scheduled for Today (${data.country_code || countryCode} ${data.phone})</div>
                </div>
                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                    <button type="button" onclick="toggleAllDeskSessions()" style="background: #fff7ed; color: #c2410c; border: 1px solid #fdba74; font-weight: 700; font-size: 0.75rem; padding: 4px 10px; border-radius: 8px; cursor: pointer;">Select All</button>
                    ${(data.bookings || []).some(b => b.status === 'NO_SHOW') ? `<button type="button" id="allowAllNoShowBtn" onclick="restoreAllNoShowsAndProceed()" style="background: #10B981; color: #fff; border: none; font-weight: 700; font-size: 0.78rem; padding: 4px 10px; border-radius: 8px; cursor: pointer;">✓ Allow All Check-In</button>` : ''}
                    <span style="font-size: 0.8rem; background: rgba(16,185,129,0.15); color: #10B981; border: 1px solid rgba(16,185,129,0.3); padding: 4px 10px; border-radius: 8px; font-weight: 700;">
                        ${data.booking_count} Today's Session(s)
                    </span>
                </div>
            </div>
            <div style="display: flex; flex-direction: column; gap: 8px;">
        `;

        window._deskLookupBookings = data.bookings || [];
        data.bookings.forEach(b => {
            const itemDue = parseFloat(b.amount_due) || 0;
            const hasDue = itemDue > 0.01;
            const isNoShow = (b.status === 'NO_SHOW');
            const isPaid = (b.status === 'PAID' || b.status === 'CASH');
            const isFulfilled = (b.status === 'ATTENDED');
            const badgeBg = hasDue ? '#ef4444' : (isNoShow ? '#f97316' : (isFulfilled ? '#10B981' : (isPaid ? '#e5b869' : '#ef4444')));
            const badgeColor = (!hasDue && !isNoShow && isPaid) ? '#000' : '#fff';
            const statusText = hasDue ? `DUE ₹${itemDue.toFixed(2)}` : (isNoShow ? 'NO SHOW' : (isFulfilled ? 'FULFILLED' : (isPaid ? 'PAID' : 'UNPAID')));

            const dzRef = String(b.payment_ref || '').toUpperCase().startsWith('DISTRICT ZOMATO:') ? String(b.payment_ref).split(':')[1]?.trim() : '';
            const rMatch = String(b.tags || '').match(/\[Remark:\s*([^\]]+)\]/i);
            const dzBadge = dzRef ? `<span class="animate-pulse" style="font-size:10px;font-weight:800;background:#f3e8ff;color:#6b21a8;border:1.5px solid #9333ea;padding:2px 7px;border-radius:6px;">DISTRICT ZOMATO CODE: ${escapeHtml(dzRef)}</span>` : '';
            const rBadge = rMatch ? `<span class="animate-pulse" style="font-size:10px;font-weight:800;background:#fef3c7;color:#991b1b;border:1.5px solid #dc2626;padding:2px 7px;border-radius:6px;">⚠️ REMARK: ${escapeHtml(rMatch[1].trim())}</span>` : '';

            previewHtml += `
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; background: rgba(0,0,0,0.25); border-radius: 8px; border: 1px solid rgba(255,255,255,0.05); gap: 10px;">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <input type="checkbox" class="desk-session-cb" value="${b.id}" checked style="width:16px;height:16px;accent-color:#10B981;cursor:pointer;flex-shrink:0;">
                        <div>
                            <div style="color: #fff; font-weight: 700; font-size: 0.9rem; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">🎮 ${b.item_name} ${dzBadge} ${rBadge}</div>
                            <div style="color: var(--muted); font-size: 0.75rem; margin-top: 2px;">Slot: <strong style="color:#fff;">${b.booking_time}</strong></div>
                        </div>
                    </div>
                    <div style="display: flex; align-items: center; gap: 6px;">
                        ${isNoShow ? `
                            <button type="button" onclick="restoreNoShowForCheckIn(${b.id})" style="background: rgba(16,185,129,0.18); border: 1px solid rgba(16,185,129,0.45); color: #10B981; font-weight: 700; font-size: 0.72rem; padding: 4px 8px; border-radius: 6px; cursor: pointer;">
                                ✓ Allow Check-In
                            </button>
                        ` : ''}
                        <span style="background: ${badgeBg}; color: ${badgeColor}; font-weight: 800; font-size: 0.75rem; padding: 4px 10px; border-radius: 6px;">
                            ${statusText}
                        </span>
                    </div>
                </div>
            `;
        });

        previewHtml += `</div>`;

        const totalCheckInDue = (window._deskLookupBookings || []).reduce((s, b) => s + (parseFloat(b.amount_due) || 0), 0);
        if (totalCheckInDue > 0.01) {
            previewHtml += `
                <div style="margin-top: 10px; padding: 10px; border-radius: 8px; background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.35); display: flex; flex-direction: column; gap: 8px;">
                    <div style="font-size: 0.78rem; color: #fca5a5; font-weight: 700;">
                        ⚠️ Balance Due: ₹${totalCheckInDue.toFixed(2)} must be paid before check-in.
                    </div>
                    <button type="button" id="btnSendCheckInPayLink" onclick="sendCheckInDuePaymentLink(${totalCheckInDue.toFixed(2)})" style="width: 100%; background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #fff; border: none; padding: 0.65rem 1rem; border-radius: 8px; font-weight: 700; font-size: 0.85rem; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
                        <span>🔗</span> Send Payment Link (₹${totalCheckInDue.toFixed(2)})
                    </button>
                </div>
            `;
        }

        resultDiv.innerHTML = previewHtml;
        resultDiv.style.display = 'block';

        // Reveal Direct Check-In button directly without WhatsApp OTP!
        if (confirmBtn) {
            confirmBtn.style.display = 'flex';
        }

    } catch (err) {
        errorDiv.textContent = 'Server error looking up customer.';
        errorDiv.style.display = 'block';
    } finally {
        btn.innerHTML = origText;
        btn.disabled = false;
    }
};

window.restoreNoShowForCheckIn = async (bookingId) => {
    try {
        const res = await fetchAuth(`/api/admin/bookings/${bookingId}/update-details`, {
            method: 'PUT',
            body: JSON.stringify({ status: 'PAID' })
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Failed to restore booking');
        if (typeof lookupCustomerForDeskCheckIn === 'function') {
            await lookupCustomerForDeskCheckIn();
        } else {
            const verifyBtn = document.querySelector('[onclick*="lookupCustomerForDeskCheckIn"]');
            if (verifyBtn) verifyBtn.click();
        }
        if (typeof loadBookings === 'function') loadBookings();
    } catch (err) {
        alert(err.message || 'Could not restore No-Show session.');
    }
};

window.sendCheckInDuePaymentLink = async (amountDue) => {
    const bookings = window._deskLookupBookings || [];
    if (!bookings.length || !amountDue || parseFloat(amountDue) <= 0) return;

    const first = bookings[0];
    const customerName = first.name || 'Customer';
    const customerPhone = first.phone || document.getElementById('deskCustomerPhone')?.value || '';
    const customerEmail = first.email || '';
    const orderIds = bookings.map(b => b.order_id).filter(Boolean);
    const numAmount = parseFloat(amountDue);

    if (!confirm(`Send payment link of ₹${numAmount.toFixed(2)} to ${customerName} (${customerPhone})?`)) return;

    const btn = document.getElementById('btnSendCheckInPayLink');
    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span>⏳</span> Sending Link...';
    }

    try {
        const res = await fetchAuth('/api/admin/payment-links', {
            method: 'POST',
            body: JSON.stringify({
                amount: numAmount,
                customer_name: customerName,
                customer_phone: customerPhone,
                customer_email: customerEmail,
                description: `Balance due at check-in`,
                order_ids: orderIds
            })
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Failed to create payment link');

        if (navigator.clipboard && data.pay_url) {
            navigator.clipboard.writeText(data.pay_url).catch(() => {});
        }
        if (data.wa_sent) {
            alert(`✓ Payment link of ₹${numAmount.toFixed(2)} sent to ${customerPhone} via WhatsApp!\n\nLink (copied):\n${data.pay_url}`);
        } else if (data.wa_me_url) {
            if (confirm(`✓ Payment link created (copied):\n${data.pay_url}\n\nOpen WhatsApp Web to send it now?`)) {
                window.open(data.wa_me_url, '_blank');
            }
        } else {
            alert(`✓ Payment link created (copied):\n${data.pay_url}`);
        }
    } catch (err) {
        alert(err.message || 'Failed to send payment link.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = origHtml;
        }
    }
};

window.toggleAllDeskSessions = function() {
    const cbs = Array.from(document.querySelectorAll('.desk-session-cb'));
    const allChecked = cbs.length > 0 && cbs.every(c => c.checked);
    cbs.forEach(c => { c.checked = !allChecked; });
};

window.confirmDirectDeskCheckIn = async () => {
    const phoneInput = document.getElementById('deskCustomerPhone');
    const countryCodeSelect = document.getElementById('deskCustomerCountryCode');
    const countryCode = (countryCodeSelect?.value || '+91').trim();
    const errorDiv = document.getElementById('deskOtpError1');
    const phone = (phoneInput.value || '').trim();

    errorDiv.style.display = 'none';

    if (!phone || phone.length < 5) {
        errorDiv.textContent = 'Please enter a valid customer phone number.';
        errorDiv.style.display = 'block';
        return;
    }

    const dueSessions = (window._deskLookupBookings || []).filter(b => (parseFloat(b.amount_due) || 0) > 0.01);
    if (dueSessions.length > 0) {
        const totalDue = dueSessions.reduce((s, b) => s + (parseFloat(b.amount_due) || 0), 0);
        const msg = `⚠️ Payment Due: ₹${totalDue.toFixed(2)} is pending on this booking. Please collect or clear the due amount first before checking in and issuing bands.`;
        errorDiv.textContent = msg;
        errorDiv.style.display = 'block';
        alert(msg);
        return;
    }

    const confirmBtn = document.getElementById('deskConfirmCheckInBtn');
    const origText = confirmBtn ? confirmBtn.innerHTML : '';
    if (confirmBtn) {
        confirmBtn.innerHTML = '<span>⏳</span> Confirming Check-In...';
        confirmBtn.disabled = true;
    }

    try {
        const selectedIds = Array.from(document.querySelectorAll('.desk-session-cb:checked')).map(cb => parseInt(cb.value, 10)).filter(Boolean);
        if (document.querySelectorAll('.desk-session-cb').length > 0 && selectedIds.length === 0) {
            errorDiv.textContent = 'Please select at least one session to check in.';
            errorDiv.style.display = 'block';
            return;
        }
        const res = await fetchAuth('/api/admin/verify/direct-checkin', {
            method: 'POST',
            body: JSON.stringify({ phone, country_code: countryCode, selected_booking_ids: selectedIds })
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
            errorDiv.textContent = data.error || 'Failed to check-in customer.';
            errorDiv.style.display = 'block';
            return;
        }

        // Reload bookings table in background so UI stays fresh
        if (typeof loadBookings === 'function') {
            loadBookings();
        }

        // Transition directly to Step 3 (Verified Sessions & Payment & Band Assignment)
        document.getElementById('deskOtpStep1').style.display = 'none';
        const step2 = document.getElementById('deskOtpStep2');
        if (step2) step2.style.display = 'none';
        document.getElementById('deskOtpStep3').style.display = 'block';

        window._lastVerifiedCustomer = {
            name: data.customer_name,
            phone: data.phone,
            country_code: data.country_code || countryCode,
            email: (data.bookings && data.bookings[0] && data.bookings[0].email) || ''
        };

        

        document.getElementById('resCustomerName').textContent = `${data.customer_name} (${data.country_code || countryCode} ${data.phone})`;

        const autoFulfillBanner = document.getElementById('resAutoFulfillBanner');
        if (data.auto_fulfilled) {
            autoFulfillBanner.innerHTML = `✓ Verified! <strong>${data.auto_fulfilled_orders.length} paid session(s) automatically marked as ATTENDED!</strong>`;
            autoFulfillBanner.style.color = '#10B981';
        } else {
            autoFulfillBanner.innerHTML = `⚠️ Customer verified, but payment is still pending. Collect payment at desk below.`;
            autoFulfillBanner.style.color = '#fbbf24';
        }

        // Store active session records in memory for real-time stepper updates & band assignments
        window._deskVerifiedBookings = (data.bookings || []).slice();
        renderDeskVerifiedBookings();

    } catch (err) {
        console.error('Direct check-in error:', err);
        errorDiv.textContent = 'Server error during check-in. Please try again.';
        errorDiv.style.display = 'block';
    } finally {
        if (confirmBtn) {
            confirmBtn.innerHTML = origText;
            confirmBtn.disabled = false;
        }
    }
};

window.sendDeskOtp = async () => {
    const phoneInput = document.getElementById('deskCustomerPhone');
    const countryCodeSelect = document.getElementById('deskCustomerCountryCode');
    const countryCode = (countryCodeSelect?.value || '+91').trim();
    const errorDiv = document.getElementById('deskOtpError1');
    const phone = (phoneInput.value || '').trim();

    errorDiv.style.display = 'none';

    if (!phone || phone.length < 5) {
        errorDiv.textContent = 'Please enter a valid customer phone number first.';
        errorDiv.style.display = 'block';
        return;
    }

    const sendBtn = document.getElementById('deskSendOtpBtn');
    const origText = sendBtn.innerHTML;
    sendBtn.innerHTML = 'Sending...';
    sendBtn.disabled = true;

    try {
        const res = await fetchAuth('/api/admin/verify/generate-otp', {
            method: 'POST',
            body: JSON.stringify({ phone, country_code: countryCode })
        });
        const data = await res.json();

        if (!res.ok) {
            errorDiv.textContent = data.error || 'Failed to generate OTP.';
            errorDiv.style.display = 'block';
            return;
        }

        // Switch to Step 2
        document.getElementById('deskOtpStep1').style.display = 'none';
        document.getElementById('deskOtpStep2').style.display = 'block';
        document.getElementById('deskTargetPhoneDisplay').textContent = `${data.country_code || countryCode} ${data.phone}`;

        const devBanner = document.getElementById('deskOtpDevBanner');
        if (data.dev_otp) {
            devBanner.innerHTML = `<strong>Testing Mode (Interakt pending):</strong> Use OTP <strong style="font-size:1.1rem; letter-spacing:2px; color:#fff;">${data.dev_otp}</strong>`;
            devBanner.style.display = 'block';
        } else {
            devBanner.style.display = 'none';
        }

        document.getElementById('deskOtpInput').value = '';
        document.getElementById('deskOtpInput').focus();

    } catch (err) {
        errorDiv.textContent = 'Server error generating OTP.';
        errorDiv.style.display = 'block';
    } finally {
        sendBtn.innerHTML = origText;
        sendBtn.disabled = false;
    }
};

window.verifyDeskOtp = async () => {
    const phoneInput = document.getElementById('deskCustomerPhone');
    const countryCodeSelect = document.getElementById('deskCustomerCountryCode');
    const countryCode = (countryCodeSelect?.value || '+91').trim();
    const otpInput = document.getElementById('deskOtpInput');
    const errorDiv = document.getElementById('deskOtpError2');
    const phone = (phoneInput.value || '').trim();
    const otp = (otpInput.value || '').trim();

    errorDiv.style.display = 'none';

    if (!otp || otp.length < 4) {
        errorDiv.textContent = 'Please enter the 4-digit code provided by the customer.';
        errorDiv.style.display = 'block';
        return;
    }

    const verifyBtn = document.getElementById('deskVerifyOtpBtn');
    const origText = verifyBtn.innerHTML;
    verifyBtn.innerHTML = 'Verifying...';
    verifyBtn.disabled = true;

    try {
        const res = await fetchAuth('/api/admin/verify/confirm-otp', {
            method: 'POST',
            body: JSON.stringify({ phone, country_code: countryCode, otp })
        });
        const data = await res.json();

        if (!res.ok) {
            errorDiv.textContent = data.error || 'Verification failed.';
            errorDiv.style.display = 'block';
            return;
        }

        // Reload all bookings table in background so fulfilled status is immediately live
        if (typeof loadBookings === 'function') {
            loadBookings();
        }

        // Switch to Step 3 (Verification Result)
        document.getElementById('deskOtpStep2').style.display = 'none';
        document.getElementById('deskOtpStep3').style.display = 'block';

        window._lastVerifiedCustomer = {
            name: data.customer_name,
            phone: data.phone,
            country_code: data.country_code || countryCode,
            email: (data.bookings && data.bookings[0] && data.bookings[0].email) || ''
        };

        

        document.getElementById('resCustomerName').textContent = `${data.customer_name} (${data.country_code || countryCode} ${data.phone})`;

        const autoFulfillBanner = document.getElementById('resAutoFulfillBanner');
        if (data.auto_fulfilled) {
            autoFulfillBanner.innerHTML = `✓ Verified! <strong>${data.auto_fulfilled_orders.length} paid session(s) automatically marked as FULFILLED!</strong>`;
            autoFulfillBanner.style.color = '#10B981';
        } else {
            autoFulfillBanner.innerHTML = `⚠️ Customer verified, but payment is still pending. Collect payment at desk.`;
            autoFulfillBanner.style.color = '#fbbf24';
        }

        // Store active session records in memory for real-time stepper updates
        window._deskVerifiedBookings = (data.bookings || []).slice();
        renderDeskVerifiedBookings();

    } catch (err) {
        errorDiv.textContent = 'Server error during verification.';
        errorDiv.style.display = 'block';
    } finally {
        verifyBtn.innerHTML = origText;
        verifyBtn.disabled = false;
    }
};

// =========================================================================
// DESK CHECK-IN: SEGREGATED ORDER CARDS & PLAYER STEPPER CONTROLS
// =========================================================================

window.renderDeskVerifiedBookings = function() {
    const listContainer = document.getElementById('deskVerifiedBookingsList');
    if (!listContainer) return;

    const bookings = window._deskVerifiedBookings || [];
    const cust = window._lastVerifiedCustomer || {};

    if (bookings.length === 0) {
        listContainer.innerHTML = `<div style="text-align: center; color: var(--muted); padding: 1.5rem 0;">No active sessions for today.</div>`;
        window._deskUnpaidDue = 0;
        window._deskUnpaidOrderIds = [];
        updateDeskPaymentUI(0);
        return;
    }

    // Group bookings by root order_id (e.g. SP_123 or PAYDUE_123)
    const ordersMap = new Map();
    bookings.forEach(b => {
        const orderKey = String(b.order_id || 'GENERAL');
        if (!ordersMap.has(orderKey)) {
            ordersMap.set(orderKey, []);
        }
        ordersMap.get(orderKey).push(b);
    });

    let html = '';

    ordersMap.forEach((items, orderId) => {
        // Compute order aggregates
        const totalOrderPlayers = items.reduce((sum, b) => sum + (parseInt(b.players, 10) || 0), 0);
        const totalOrderAmount = items.reduce((sum, b) => sum + (parseFloat(b.price) || 0), 0);
        const isAllPaid = items.every(b => b.status === 'PAID' || b.status === 'CASH' || b.status === 'ATTENDED');
        const isAllCancelled = items.every(b => b.status === 'CANCELLED');
        const isAttended = items.every(b => b.status === 'ATTENDED');

        // Order card header styles
        let orderBadgeHtml = '';
        if (isAllCancelled) {
            orderBadgeHtml = `<span style="background: rgba(239,68,68,0.15); color: #f87171; border: 1px solid rgba(239,68,68,0.3); font-weight: 800; font-size: 0.72rem; padding: 4px 10px; border-radius: 6px;">CANCELLED / WALKOUT</span>`;
        } else if (isAttended) {
            orderBadgeHtml = `<span style="background: rgba(16,185,129,0.15); color: #10B981; border: 1px solid rgba(16,185,129,0.3); font-weight: 800; font-size: 0.72rem; padding: 4px 10px; border-radius: 6px;">✓ ATTENDED / READY</span>`;
        } else if (isAllPaid) {
            orderBadgeHtml = `<span style="background: rgba(16,185,129,0.15); color: #10B981; border: 1px solid rgba(16,185,129,0.3); font-weight: 800; font-size: 0.72rem; padding: 4px 10px; border-radius: 6px;">✓ PAID ONLINE</span>`;
        } else {
            orderBadgeHtml = `<span style="background: rgba(239,68,68,0.15); color: #f87171; border: 1px solid rgba(239,68,68,0.3); font-weight: 800; font-size: 0.72rem; padding: 4px 10px; border-radius: 6px;">⚠️ PAY AT DESK</span>`;
        }

        // Check if any items in this order have an applied coupon
        const orderCoupon = (items.find(b => b.applied_coupon)?.applied_coupon || '').trim();
        const deskVipCouponBadge = orderCoupon ? `
            <span style="font-family: monospace; font-size: 0.72rem; font-weight: 800; background: #fef3c7; color: #451a03; border: 1px solid #fcd34d; padding: 2px 7px; border-radius: 6px; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 1px 2px rgba(0,0,0,0.05);">
                ⭐ VIP BAND: ${escapeHtml(orderCoupon)}
            </span>
        ` : '';
        const orderTagsStr = (orderSlots || []).map(s => s.tags || '').join(' ');
        const remarkMatch = orderTagsStr.match(/\[Remark:\s*([^\]]+)\]/i);
        const deskRemarkBadge = remarkMatch ? `
            <span class="animate-pulse" style="font-size: 0.75rem; font-weight: 800; background: #fef3c7; color: #991b1b; border: 2px solid #dc2626; padding: 3px 9px; border-radius: 6px; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 0 8px rgba(220,38,38,0.25);">
                ⚠️ REMARK: ${escapeHtml(remarkMatch[1].trim())}
            </span>
        ` : '';

        html += `
            <div class="desk-order-card" style="background: rgba(255,255,255,0.02); border: 1.5px solid ${isAllPaid ? 'rgba(16,185,129,0.35)' : 'rgba(239,68,68,0.35)'}; border-radius: 14px; padding: 1.15rem; margin-bottom: 0.9rem;">
                
                <!-- Order Card Header -->
                <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(255,255,255,0.06); padding-bottom: 0.75rem; margin-bottom: 0.9rem; flex-wrap: wrap; gap: 8px;">
                    <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                        <span style="font-size: 1.1rem;">🧾</span>
                        <div>
                            <span style="background: rgba(229,184,105,0.15); border: 1px solid rgba(229,184,105,0.3); color: var(--gold); font-family: monospace; font-weight: 800; font-size: 0.85rem; padding: 2px 8px; border-radius: 6px;">
                                Order #${escapeHtml(orderId)}
                            </span>
                            <span style="color: var(--muted); font-size: 0.75rem; margin-left: 8px;">
                                👥 ${totalOrderPlayers} Player(s) &bull; Total: <strong style="color: #fff;">₹${totalOrderAmount.toFixed(2)}</strong>
                            </span>
                        </div>
                        ${deskVipCouponBadge}
                        ${deskRemarkBadge}
                        ${(() => {
                            const dzRef = (orderSlots || []).map(s => s.payment_ref || '').find(r => r.toUpperCase().startsWith('DISTRICT ZOMATO:'));
                            if (!dzRef) return '';
                            const code = dzRef.split(':')[1]?.trim() || '';
                            return `<span class="animate-pulse" style="font-size: 0.75rem; font-weight: 800; background: #f3e8ff; color: #6b21a8; border: 2px solid #9333ea; padding: 3px 9px; border-radius: 6px; display: inline-flex; align-items: center; gap: 4px;">DISTRICT ZOMATO CODE: ${escapeHtml(code)}</span>`;
                        })()}
                    </div>
                    <div>
                        ${orderBadgeHtml}
                    </div>
                </div>

                <!-- Session / Ticket Items Inside Order -->
                <div style="display: flex; flex-direction: column; gap: 10px;">
        `;

        items.forEach(b => {
            const playersCount = parseInt(b.players, 10) || 0;
            const priceNum = parseFloat(b.price) || 0;
            const isCancelled = (b.status === 'CANCELLED' || playersCount === 0);

            // Resolve wristband badge for slot (only if explicitly configured)
            let wristbandBadgeHtml = '';
            if (typeof getSlotWristbandColor === 'function' && typeof getWristbandBadgeStyle === 'function') {
                const colorInfo = getSlotWristbandColor(b.booking_time);
                if (colorInfo && colorInfo.hex) {
                    const badgeStyle = getWristbandBadgeStyle(colorInfo.hex);
                    wristbandBadgeHtml = `
                        <div style="display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px; border-radius: 12px; font-weight: 700; font-size: 0.72rem; background: ${badgeStyle.backgroundColor}; border: 1px solid ${badgeStyle.borderColor}; color: ${badgeStyle.color};">
                            <span style="width: 8px; height: 8px; border-radius: 50%; background: ${colorInfo.hex};"></span>
                            <span>${escapeHtml(colorInfo.name)}</span>
                        </div>
                    `;
                }
            }

            html += `
                <div id="desk-booking-row-${b.id}" style="background: ${isCancelled ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.25)'}; border: 1px solid ${isCancelled ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.06)'}; border-radius: 10px; padding: 0.9rem; ${isCancelled ? 'opacity: 0.6;' : ''}">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 10px;">
                        
                        <!-- Left: Simulator & Timing -->
                        <div style="flex: 1; min-width: 220px;">
                            <div style="display: flex; align-items: center; gap: 8px;">
                                <span style="font-size: 1.15rem;">🎮</span>
                                <span style="font-weight: 800; color: #fff; font-size: 1rem;">${escapeHtml(b.item_name)}</span>
                            </div>
                            <div style="display: flex; align-items: center; gap: 8px; margin-top: 6px; flex-wrap: wrap;">
                                <span style="color: var(--gold); font-size: 0.78rem; font-weight: 700;">📅 ${escapeHtml(b.booking_date)}</span>
                                <span style="color: #fff; font-size: 0.78rem; font-weight: 700;">⏰ ${escapeHtml(b.booking_time)}</span>
                                ${wristbandBadgeHtml}
                            </div>
                        </div>

                        <!-- Right: Stepper Controls & Release Slot -->
                        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                            
                            <!-- Player Count / Opt Out Pill (Only Opt-Out [-] allowed, no extras) -->
                            <div style="display: inline-flex; align-items: center; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12); border-radius: 20px; padding: 2px 6px;">
                                ${playersCount > 0 ? `
                                    <button type="button" onclick="adjustDeskPlayerCount(${b.id}, -1)" title="Opt Out 1 Player (-1)" style="background: transparent; border: none; color: #f87171; width: 26px; height: 26px; border-radius: 50%; cursor: pointer; font-weight: 800; font-size: 1.1rem; display: flex; align-items: center; justify-content: center;" onmouseover="this.style.background='rgba(239,68,68,0.2)'" onmouseout="this.style.background='transparent'">
                                        &minus;
                                    </button>
                                ` : ''}
                                
                                <span style="color: #fff; font-weight: 800; font-size: 0.85rem; padding: 0 8px; display: inline-flex; align-items: center;">
                                    ${playersCount} Player${playersCount === 1 ? '' : 's'}
                                </span>
                            </div>

                            <!-- Price Pill -->
                            <div style="min-width: 85px; text-align: right;">
                                <div style="font-size: 0.95rem; font-weight: 800; color: #fff;">₹${priceNum.toFixed(2)}</div>
                                <div style="font-size: 0.68rem; color: var(--muted);">${playersCount > 0 ? `(₹${(priceNum / playersCount).toFixed(0)}/ea)` : 'Cancelled'}</div>
                            </div>

                            <!-- Upgrade Button -->
                            <button type="button" onclick="openUpgradeBookingModal(${b.id})" title="Upgrade Simulator or Player Combo" style="background: rgba(229,184,105,0.12); border: 1px solid rgba(229,184,105,0.35); color: var(--gold); border-radius: 8px; padding: 6px 10px; cursor: pointer; font-size: 0.75rem; font-weight: 700; display: inline-flex; align-items: center; gap: 4px;" onmouseover="this.style.background='rgba(229,184,105,0.2)'" onmouseout="this.style.background='rgba(229,184,105,0.12)'">
                                <span>🚀</span> Upgrade
                            </button>

                            <!-- Edit / Reschedule Button -->
                            <button type="button" onclick="openEditBookingModal(${b.id})" title="Change Simulator, Date or Time Slot" style="background: rgba(59,130,246,0.12); border: 1px solid rgba(59,130,246,0.35); color: #60a5fa; border-radius: 8px; padding: 6px 10px; cursor: pointer; font-size: 0.75rem; font-weight: 700; display: inline-flex; align-items: center; gap: 4px;" onmouseover="this.style.background='rgba(59,130,246,0.2)'" onmouseout="this.style.background='rgba(59,130,246,0.12)'">
                                <span>📅</span> Edit / Reschedule
                            </button>

                            <!-- Release / Walkout Button -->
                            <button type="button" onclick="cancelDeskBookingSlot(${b.id})" title="Release Simulator Slot (Walkout / Not Interested)" style="background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.25); color: #f87171; border-radius: 8px; padding: 6px 10px; cursor: pointer; font-size: 0.75rem; font-weight: 700; display: inline-flex; align-items: center; gap: 4px;" onmouseover="this.style.background='rgba(239,68,68,0.2)'" onmouseout="this.style.background='rgba(239,68,68,0.1)'">
                                <span>🚫</span> Release Slot
                            </button>
                </div>
            `;
        });

        html += `
                </div>
            </div>
        `;
    });

    listContainer.innerHTML = html;

    // Recalculate unpaid balance dynamically based only on attending participants
    const unpaidBookings = bookings.filter(b => b.status !== 'PAID' && b.status !== 'CASH' && b.status !== 'ATTENDED' && b.status !== 'CANCELLED');
    const totalDue = unpaidBookings.reduce((sum, b) => sum + (parseFloat(b.price) || 0), 0);

    window._deskUnpaidDue = totalDue;
    window._deskUnpaidOrderIds = Array.from(new Set(unpaidBookings.map(b => b.order_id)));

    updateDeskPaymentUI(totalDue);
};

// Adjust player count via stepper: ONLY OPT-OUT (delta < 0) allowed, no extras
window.adjustDeskPlayerCount = async function(bookingId, delta) {
    if (delta > 0) return; // Prevent adding extra players

    const booking = (window._deskVerifiedBookings || []).find(b => b.id === bookingId);
    if (!booking) return;

    const current = parseInt(booking.players, 10) || 0;
    const nextCount = Math.max(0, current + delta);

    if (nextCount === current) return;

    if (nextCount === 0) {
        if (!confirm(`Are you sure you want to opt out all players for ${booking.item_name}?\nThis will cancel the session and release the simulator slot.`)) {
            return;
        }
    } else {
        if (!confirm(`Opt out 1 player from ${booking.item_name}?\nRemaining players will be ${nextCount}.`)) {
            return;
        }
    }

    await callCancelWalkoutApi({ booking_id: bookingId, target_quantity: nextCount });
};

// Release slot button (mark walkout & free simulator slot)
window.cancelDeskBookingSlot = async function(bookingId) {
    const booking = (window._deskVerifiedBookings || []).find(b => b.id === bookingId);
    if (!booking) return;

    if (!confirm(`Are you sure you want to release the simulator slot for ${booking.item_name} (${booking.booking_time})?\nThis session will be marked as CANCELLED/WALKOUT.`)) {
        return;
    }

    await callCancelWalkoutApi({ booking_id: bookingId, target_quantity: 0, reason: 'Staff released slot at desk' });
};

// API caller for adjusting players / cancelling walkouts
async function callCancelWalkoutApi(payload) {
    try {
        const res = await fetchAuth('/api/admin/verify/cancel-walkout', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
            alert(data.error || 'Failed to update player count.');
            return;
        }

        // Update in-memory session record
        const booking = (window._deskVerifiedBookings || []).find(b => b.id === payload.booking_id);
        if (booking) {
            booking.players = data.players;
            booking.price = data.price;
            booking.status = data.status;
        }

        // Re-render UI and recalculate desk payment due immediately
        renderDeskVerifiedBookings();

        // Refresh underlying admin bookings table in background
        if (typeof loadBookings === 'function') loadBookings();

    } catch (err) {
        console.error('Error in callCancelWalkoutApi:', err);
        alert('Server error updating player count.');
    }
}

// Update Desk Payment Collection box and Done/Close button
function updateDeskPaymentUI(totalDue) {
    const paymentBox = document.getElementById('deskPaymentCollectionBox');
    const doneCloseBtn = document.getElementById('deskDoneCloseBtn');
    const dueDisplay = document.getElementById('deskTotalDueDisplay');
    const amtInput = document.getElementById('deskAmountCollectedInput');

    // Reset payment link UI banner when customer changes or session re-renders
    const payLinkRow = document.getElementById('deskPayLinkRow');
    if (payLinkRow) {
        payLinkRow.style.display = (window._deskPaymentLinkEnabled !== false && totalDue > 0) ? 'flex' : 'none';
    }
    const payLinkBanner = document.getElementById('deskPayLinkBanner');
    if (payLinkBanner && !window._activeDeskPayUrl) {
        payLinkBanner.style.display = 'none';
    }

    if (totalDue > 0) {
        if (paymentBox) paymentBox.style.display = 'block';
        if (dueDisplay) dueDisplay.textContent = `₹${totalDue.toFixed(2)}`;
        if (amtInput && !amtInput.value) amtInput.placeholder = `Enter ₹${totalDue.toFixed(2)}`;
        window.updateDeskPaymentValidation();
    } else {
        if (paymentBox) paymentBox.style.display = 'none';
        if (doneCloseBtn) {
            doneCloseBtn.disabled = false;
            doneCloseBtn.style.opacity = '1';
            doneCloseBtn.style.cursor = 'pointer';
            doneCloseBtn.style.background = 'linear-gradient(135deg, #e5b869, #c9952f)';
            doneCloseBtn.style.color = '#000';
            doneCloseBtn.style.boxShadow = 'none';
            doneCloseBtn.innerHTML = 'Done / Close';
        }
    }
}

// Generate & send Payment Link via WhatsApp directly from Check-In modal
window._activeDeskPayUrl = null;
window._activeDeskPayPhone = null;
window._activeDeskPayAmount = null;

window.generateAndSendDeskPaymentLink = async function() {
    const cust = window._lastVerifiedCustomer || {};
    const totalDue = window._deskUnpaidDue || 0;
    const btn = document.getElementById('deskSendPayLinkBtn');
    const banner = document.getElementById('deskPayLinkBanner');
    const urlInput = document.getElementById('deskPayLinkUrlInput');
    const idText = document.getElementById('deskPayLinkIdText');
    const statusMsg = document.getElementById('deskPayLinkStatusMsg');

    if (totalDue <= 0) {
        alert('No outstanding amount due for this customer.');
        return;
    }

    const customerPhone = cust.phone || document.getElementById('deskCustomerPhone')?.value || '';
    const countryCode = cust.country_code || document.getElementById('deskCustomerCountryCode')?.value || '+91';
    const customerName = cust.name || 'Driver';
    const customerEmail = cust.email || '';

    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span>⏳</span> Generating Link...';
    }

    try {
        const orderSummary = (window._deskUnpaidOrderIds && window._deskUnpaidOrderIds.length > 0)
            ? `Sim Session (${window._deskUnpaidOrderIds.join(', ')})`
            : 'Sim Podium Session Payment';

        const res = await fetchAuth('/api/admin/payment-links', {
            method: 'POST',
            body: JSON.stringify({
                amount: totalDue,
                customer_name: customerName,
                customer_phone: customerPhone,
                customer_email: customerEmail,
                description: orderSummary,
                order_ids: window._deskUnpaidOrderIds
            })
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to create payment link');
        }

        window._activeDeskPayUrl = data.pay_url;
        window._activeDeskPayAmount = data.amount;
        window._activeDeskPayPhone = customerPhone;

        // Populate and display link banner
        if (banner) banner.style.display = 'block';
        if (urlInput) urlInput.value = data.pay_url;
        if (idText) idText.textContent = `#${data.link_id}`;
        if (statusMsg) {
            if (data.wa_sent) {
                statusMsg.textContent = '✓ Payment Link Sent via WhatsApp Business!';
            } else {
                statusMsg.textContent = '✓ Payment Link Ready! Waiting for customer to pay online...';
            }
            statusMsg.style.color = '#86efac';
        }

        // Auto-fill transaction reference and amount only AFTER payment is verified online
        // Do NOT populate or enable the confirm button prematurely while payment is still pending!
        window._activeDeskPayLinkId = data.link_id;
        window._activeDeskPayLinkPaid = false;

        // Clear any previous values so staff cannot fulfill before payment is completed
        const txnRefInput = document.getElementById('deskTxnRefInput');
        if (txnRefInput) {
            txnRefInput.value = '';
            txnRefInput.placeholder = 'Waiting for customer to pay online...';
        }
        const amtInput = document.getElementById('deskAmountCollectedInput');
        if (amtInput) {
            amtInput.value = '';
            amtInput.placeholder = totalDue.toFixed(2);
        }
        window.updateDeskPaymentValidation();

        // Save last WhatsApp URL for manual re-open if needed, but do NOT automatically pop up WhatsApp web/app
        if (data.wa_me_url) {
            window._lastWaMeUrl = data.wa_me_url;
        }

        // Start live polling to check if the payment goes through online
        window.startDeskPaymentPolling(data.link_id, totalDue);

        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span>📲</span> Re-send Link via WhatsApp';
        }
    } catch (err) {
        console.error('Check-in payment link error:', err);
        alert('Error generating payment link: ' + err.message);
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = origHtml;
        }
    }
};

window._deskPayPollTimer = null;

window.stopDeskPaymentPolling = function() {
    if (window._deskPayPollTimer) {
        clearInterval(window._deskPayPollTimer);
        window._deskPayPollTimer = null;
    }
};

window.startDeskPaymentPolling = function(linkId, expectedAmount) {
    window.stopDeskPaymentPolling();
    if (!linkId) return;

    let pollCount = 0;
    const maxPolls = 180; // Poll for ~6 minutes (every 2 seconds)

    window._deskPayPollTimer = setInterval(async () => {
        pollCount++;
        if (pollCount > maxPolls) {
            window.stopDeskPaymentPolling();
            return;
        }

        try {
            const res = await fetch(`/api/pay-link/${encodeURIComponent(linkId)}`);
            if (!res.ok) return;
            const linkData = await res.json();

            if (linkData && linkData.status === 'PAID') {
                window.stopDeskPaymentPolling();
                window._activeDeskPayLinkPaid = true;
                console.log(`[Desk Payment Poll] Payment verified for ${linkId}!`, linkData);

                // Update UI banner to show verified green status
                const statusMsg = document.getElementById('deskPayLinkStatusMsg');
                if (statusMsg) {
                    statusMsg.innerHTML = '🎉 <strong>Payment Received Online!</strong> Customer has successfully completed payment.';
                    statusMsg.style.color = '#4ade80';
                }

                // Update transaction reference and amount now that payment is actually verified
                const txnRefInput = document.getElementById('deskTxnRefInput');
                if (txnRefInput) {
                    txnRefInput.value = linkData.icici_txn_id || linkData.link_id;
                }
                const amtInput = document.getElementById('deskAmountCollectedInput');
                if (amtInput) {
                    amtInput.value = (linkData.amount || expectedAmount || window._deskUnpaidDue || 0).toFixed(2);
                }

                // Trigger validation to highlight ready-to-fulfill state
                window.updateDeskPaymentValidation();

                const indicator = document.getElementById('deskPaymentStatusIndicator');
                if (indicator) {
                    indicator.innerHTML = `<span>✅</span> <strong>Verified Online Payment (Txn #${linkData.icici_txn_id || linkId})!</strong> Click below to fulfill.`;
                    indicator.style.color = '#10B981';
                    indicator.style.background = 'rgba(16,185,129,0.18)';
                    indicator.style.border = '1px solid rgba(16,185,129,0.5)';
                }
            }
        } catch (e) {
            console.warn('[Desk Payment Poll] Error checking status:', e);
        }
    }, 2000);
};

window.reopenDeskPayLinkWhatsApp = function() {
    if (window._lastWaMeUrl) {
        window.open(window._lastWaMeUrl, '_blank');
        return;
    }
    if (!window._activeDeskPayUrl) {
        alert('No payment link generated yet.');
        return;
    }

    const phone = (window._activeDeskPayPhone || '').replace(/\D/g, '');
    let phoneParam = phone;
    if (phone.length === 10) {
        phoneParam = `91${phone}`;
    }

    const custName = (window._lastVerifiedCustomer?.name || 'Driver').trim();
    const amountStr = parseFloat(window._activeDeskPayAmount || 0).toFixed(2);

    const msg = `Hi ${custName}! 🏁\n\nHere is your secure payment link for your session at Havoc Sim Podium:\n\n• Amount Due: ₹${amountStr}\n• Payment Link: ${window._activeDeskPayUrl}\n\nTap the link above to complete your payment online.`;

    const waUrl = phoneParam 
        ? `https://wa.me/${phoneParam}?text=${encodeURIComponent(msg)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;

    window.open(waUrl, '_blank');
};

window.copyDeskPayLinkUrl = function() {
    const input = document.getElementById('deskPayLinkUrlInput');
    if (input && input.value) {
        navigator.clipboard.writeText(input.value).then(() => {
            alert('✓ Payment Link copied to clipboard!');
        });
    }
};

window.updateDeskPaymentValidation = function() {
    const expected = window._deskUnpaidDue || 0;
    const btn = document.getElementById('deskDoneCloseBtn');
    const indicator = document.getElementById('deskPaymentStatusIndicator');
    const txnInput = document.getElementById('deskTxnRefInput');
    const amtInput = document.getElementById('deskAmountCollectedInput');

    if (expected <= 0) {
        if (btn) {
            btn.disabled = false;
            btn.style.opacity = '1';
            btn.style.cursor = 'pointer';
            btn.innerHTML = 'Done / Close';
        }
        return;
    }

    const txnRef = (txnInput?.value || '').trim();
    const enteredAmt = parseFloat(amtInput?.value);
    const amtMatches = !isNaN(enteredAmt) && Math.abs(enteredAmt - expected) < 0.01;
    const hasRef = txnRef.length > 0;

    // If an online payment link was generated for this session, check if it's still unpaid.
    // If the transaction reference entered matches the pending payment link (or begins with PL_),
    // DO NOT allow confirmation until verified by the polling system or gateway!
    const isPaymentLinkRef = txnRef.startsWith('PL_');
    const isPendingPaymentLink = isPaymentLinkRef && (!window._activeDeskPayLinkPaid);

    if (isPendingPaymentLink) {
        if (btn) {
            btn.disabled = true;
            btn.style.opacity = '0.45';
            btn.style.cursor = 'not-allowed';
            btn.style.background = 'linear-gradient(135deg, #e5b869, #c9952f)';
            btn.style.color = '#000';
            btn.style.boxShadow = 'none';
            btn.innerHTML = '<span>⏳</span> Waiting for Online Payment...';
        }
        if (indicator) {
            indicator.innerHTML = `<span>⏳</span> Payment link <strong>#${txnRef}</strong> has been sent. Waiting for customer to complete payment online...`;
            indicator.style.color = '#e5b869';
            indicator.style.background = 'rgba(229, 184, 105, 0.12)';
            indicator.style.border = '1px solid rgba(229, 184, 105, 0.3)';
        }
        return;
    }

    if (amtMatches && hasRef) {
        if (indicator) {
            indicator.innerHTML = `<span>✅</span> Amount matched (₹${expected.toFixed(2)}) & reference recorded! Ready to complete.`;
            indicator.style.color = '#10B981';
            indicator.style.background = 'rgba(16,185,129,0.12)';
            indicator.style.border = '1px solid rgba(16,185,129,0.3)';
        }

        if (btn) {
            btn.disabled = false;
            btn.style.opacity = '1';
            btn.style.cursor = 'pointer';
            btn.style.background = 'linear-gradient(135deg, #10B981, #059669)';
            btn.style.color = '#fff';
            btn.style.boxShadow = '0 4px 18px rgba(16,185,129,0.4)';
            btn.innerHTML = `<span>✓</span> Confirm Payment (₹${expected.toFixed(2)}) & Fulfill Order`;
        }
    } else {
        if (btn) {
            btn.disabled = true;
            btn.style.opacity = '0.45';
            btn.style.cursor = 'not-allowed';
            btn.style.background = 'linear-gradient(135deg, #e5b869, #c9952f)';
            btn.style.color = '#000';
            btn.style.boxShadow = 'none';
            btn.innerHTML = '<span>🔒</span> Done / Close (Enter Payment First)';
        }

        if (indicator) {
            if (!isNaN(enteredAmt) && !amtMatches) {
                indicator.innerHTML = `<span>⚠️</span> Amount mismatch: Entered ₹${enteredAmt.toFixed(2)} vs Required ₹${expected.toFixed(2)}`;
            } else if (!hasRef && amtMatches) {
                indicator.innerHTML = `<span>⚠️</span> Please enter Transaction Reference / Note (e.g. UPI Ref / Cash).`;
            } else {
                indicator.innerHTML = `<span>⚠️</span> Enter transaction reference and exact amount collected (₹${expected.toFixed(2)}) to enable completion.`;
            }
            indicator.style.color = '#f87171';
            indicator.style.background = 'rgba(239,68,68,0.1)';
            indicator.style.border = '1px solid rgba(239,68,68,0.25)';
        }
    }
};

window.handleDeskDoneClose = async function() {
    const btn = document.getElementById('deskDoneCloseBtn');
    if (btn && btn.disabled) return;

    const cust = window._lastVerifiedCustomer;

    if (window._deskUnpaidDue && window._deskUnpaidDue > 0) {
        const txnRef = (document.getElementById('deskTxnRefInput')?.value || '').trim();
        const enteredAmt = parseFloat(document.getElementById('deskAmountCollectedInput')?.value);

        btn.disabled = true;
        btn.innerHTML = 'Processing Payment...';

        try {
            const res = await fetchAuth('/api/admin/verify/collect-and-fulfill', {
                method: 'POST',
                body: JSON.stringify({
                    order_ids: window._deskUnpaidOrderIds,
                    amount_collected: enteredAmt,
                    transaction_ref: txnRef
                })
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                alert(data.error || 'Failed to record payment');
                btn.disabled = false;
                window.updateDeskPaymentValidation();
                return;
            }

            // Success! Reload bookings
            if (typeof loadBookings === 'function') await loadBookings();

            alert('✓ Payment of ₹' + enteredAmt.toFixed(2) + ' recorded! Order is now marked as PAID and FULFILLED.');
            closeDeskOtpModal();
        } catch (err) {
            console.error(err);
            alert('Network or server error while completing payment.');
            btn.disabled = false;
            window.updateDeskPaymentValidation();
        }
    } else {
        closeDeskOtpModal();
    }
};

window.resendDeskReviewRequest = function() {};

// =========================================================================
// BAND INVENTORY MANAGEMENT (Common shared pool with Havoc RC Fun Zone)
// =========================================================================

let bandInventorySummary = null;
let bandAvailableItems = [];
let bandIssuedItems = [];
let currentBandSubTab = 'summary';
let selectedStockColor = { hex: "#06B6D4", name: "Cyan / Neon Blue" };
let bandMasterSearchTimer = null;
let bandMovementSearchTimer = null;

// Tab switcher for Band Inventory subviews
window.switchBandSubTab = (tab) => {
    currentBandSubTab = tab;
    ['summary', 'master', 'categories', 'movements', 'reports'].forEach(t => {
        const viewEl = document.getElementById(`bandView-${t}`);
        const btnEl = document.getElementById(`bandSubTab-${t}`);
        if (viewEl) viewEl.style.display = (t === tab) ? 'block' : 'none';
        if (btnEl) {
            if (t === tab) {
                btnEl.style.background = 'rgba(229,184,105,0.15)';
                btnEl.style.color = 'var(--gold)';
                btnEl.style.borderColor = 'rgba(229,184,105,0.4)';
                btnEl.style.fontWeight = '700';
            } else {
                btnEl.style.background = 'transparent';
                btnEl.style.color = 'var(--muted)';
                btnEl.style.borderColor = 'var(--border)';
                btnEl.style.fontWeight = '600';
            }
        }
    });

    if (tab === 'summary') loadBandSummary();
    if (tab === 'master') loadBandItemsList();
    if (tab === 'categories') loadBandCategoriesList();
    if (tab === 'movements') loadBandTransactionsList();
};

window.refreshBandInventoryData = async () => {
    await loadBandSummary();
    if (currentBandSubTab === 'master') await loadBandItemsList();
    if (currentBandSubTab === 'categories') await loadBandCategoriesList();
    if (currentBandSubTab === 'movements') await loadBandTransactionsList();
};

// Load Summary & KPI Cards
async function loadBandSummary() {
    try {
        const res = await fetchAuth('/api/admin/bands/summary');
        if (!res.ok) {
            console.error('Failed to load band summary');
            return;
        }
        const data = await res.json();
        bandInventorySummary = data;

        // Populate KPI Cards
        const elAvail = document.getElementById('bandStatAvailable');
        const elIssued = document.getElementById('bandStatIssued');
        const elActive = document.getElementById('bandStatActivePool');
        const elRate = document.getElementById('bandStatRate');
        const elDamaged = document.getElementById('bandStatDamagedLost');
        const elToday = document.getElementById('bandStatTodayMoves');
        const elBadge = document.getElementById('bandMasterCountBadge');

        if (elAvail) elAvail.textContent = data.available || 0;
        if (elIssued) elIssued.textContent = data.issued || 0;
        if (elActive) elActive.textContent = data.activeInventory || 0;
        if (elRate) elRate.textContent = `${data.availabilityRate || 0}%`;
        if (elDamaged) elDamaged.textContent = (data.damaged || 0) + (data.lost || 0);
        if (elToday) elToday.textContent = `${data.issuedToday || 0} / ${data.returnedToday || 0}`;
        if (elBadge) elBadge.textContent = data.totalBands || 0;

        // Low stock banner
        const lowBanner = document.getElementById('bandLowStockBanner');
        const lowList = document.getElementById('bandLowStockList');
        if (lowBanner && lowList) {
            if (data.lowStockColors && data.lowStockColors.length > 0) {
                lowBanner.style.display = 'block';
                lowList.innerHTML = data.lowStockColors.map(c => `
                    <span style="display:inline-flex; align-items:center; gap:6px; background:rgba(0,0,0,0.3); border:1px solid rgba(239,68,68,0.4); padding:4px 10px; border-radius:20px; font-size:0.78rem; color:#fff;">
                        <span style="width:10px; height:10px; border-radius:50%; background:${c.color_hex};"></span>
                        <strong>${escapeHtml(c.color_name)}</strong>: ${c.available} left
                    </span>
                `).join('');
            } else {
                lowBanner.style.display = 'none';
            }
        }

        // Color breakdown cards (RC Fun Zone parity)
        const colorGrid = document.getElementById('bandColorCardsGrid');
        if (colorGrid) {
            if (!data.colorBreakdown || data.colorBreakdown.length === 0) {
                colorGrid.innerHTML = `<div style="color:var(--muted); padding:2rem; text-align:center; grid-column:1/-1;">No wristbands registered yet. Click '+ Stock In' to add starter bands.</div>`;
            } else {
                colorGrid.innerHTML = data.colorBreakdown.map(c => {
                    const availPct = c.total > 0 ? Math.round((c.available / c.total) * 100) : 0;
                    const hasStock = c.total > 0;
                    return `
                        <div onclick="openColorStockActionModal('${c.color_hex}', '${escapeHtml(c.color_name)}')" style="background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-top: 3px solid ${c.color_hex}; border-radius: 14px; padding: 1.15rem; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.transform='translateY(-2px)'; this.style.borderColor='${c.color_hex}'" onmouseout="this.style.transform='none'; this.style.borderColor='var(--border)'">
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.85rem;">
                                <div style="display: flex; align-items: center; gap: 8px;">
                                    <span style="width: 12px; height: 12px; border-radius: 50%; background: ${c.color_hex}; box-shadow: 0 0 8px ${c.color_hex}aa;"></span>
                                    <span style="font-weight: 700; color: #fff; font-size: 0.95rem; text-transform: uppercase;">${escapeHtml(c.color_name)}</span>
                                </div>
                                <span style="font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 6px; ${hasStock ? `background: ${c.color_hex}22; color: ${c.color_hex}; border: 1px solid ${c.color_hex}44;` : 'background: rgba(255,255,255,0.05); color: var(--muted); border: 1px dashed rgba(255,255,255,0.15);'}">
                                    ${hasStock ? `${c.total} Total` : 'No Stock Yet'}
                                </span>
                            </div>

                            <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 0.6rem 0; border-top: 1px solid rgba(255,255,255,0.06); text-align: center;">
                                <div>
                                    <span style="display: block; font-size: 0.65rem; text-transform: uppercase; font-weight: 700; color: var(--muted);">In Stock</span>
                                    <span style="font-family: monospace; font-weight: 700; font-size: 0.92rem; color: ${c.available > 0 ? '#10B981' : 'var(--muted)'};">${c.available}</span>
                                </div>
                                <div>
                                    <span style="display: block; font-size: 0.65rem; text-transform: uppercase; font-weight: 700; color: var(--muted);">Issued</span>
                                    <span style="font-family: monospace; font-weight: 700; font-size: 0.92rem; color: ${c.issued > 0 ? '#f59e0b' : 'var(--muted)'};">${c.issued}</span>
                                </div>
                                <div>
                                    <span style="display: block; font-size: 0.65rem; text-transform: uppercase; font-weight: 700; color: var(--muted);">Damaged</span>
                                    <span style="font-family: monospace; font-weight: 700; font-size: 0.92rem; color: ${(c.damaged || 0) > 0 ? '#f87171' : 'var(--muted)'};">${c.damaged || 0}</span>
                                </div>
                            </div>

                            <!-- Bottom Action / Options link -->
                            <div style="margin-top: 0.6rem; pt-2; border-top: 1px solid rgba(255,255,255,0.04); display: flex; align-items: center; justify-content: space-between; font-size: 0.72rem; color: var(--muted);">
                                <span style="display: flex; align-items: center; gap: 4px; font-weight: 600; color: var(--gold);">
                                    <span>+</span> ${hasStock ? 'Manage & Add Series' : 'Add Inventory Now'}
                                </span>
                                <span style="font-weight: 600; opacity: 0.85;">Options &rarr;</span>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        // Render Category / Offer Breakdown Cards Grid
        const catGrid = document.getElementById('bandCategoryCardsGrid');
        if (catGrid) {
            if (!data.categoryBreakdown || data.categoryBreakdown.length === 0) {
                catGrid.innerHTML = `<div style="color:var(--muted); padding:2rem; text-align:center; grid-column:1/-1;">No offer tiers created yet.</div>`;
            } else {
                catGrid.innerHTML = data.categoryBreakdown.map(cat => {
                    const catAvailPct = cat.total > 0 ? Math.round((cat.available / cat.total) * 100) : 0;
                    return `
                        <div style="background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-top: 3px solid var(--gold); border-radius: 12px; padding: 1.15rem; transition: transform 0.2s;" onmouseover="this.style.transform='translateY(-2px)'" onmouseout="this.style.transform='none'">
                            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.8rem;">
                                <div>
                                    <div style="font-weight: 700; color: #fff; font-size: 0.95rem;">${escapeHtml(cat.category)}</div>
                                    <div style="font-size: 0.72rem; color: var(--muted); margin-top: 2px;">Offer / Tier</div>
                                </div>
                                <span style="font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 6px; background: rgba(229,184,105,0.12); color: var(--gold);">${cat.total} bands</span>
                            </div>

                            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 0.8rem; font-size: 0.82rem;">
                                <div style="background: rgba(16,185,129,0.08); border: 1px solid rgba(16,185,129,0.2); padding: 6px 10px; border-radius: 8px;">
                                    <div style="font-size: 0.68rem; color: #10B981; font-weight: 700; text-transform: uppercase;">In Stock</div>
                                    <div style="font-size: 1.15rem; font-weight: 800; color: #fff;">${cat.available}</div>
                                </div>
                                <div style="background: rgba(59,130,246,0.08); border: 1px solid rgba(59,130,246,0.2); padding: 6px 10px; border-radius: 8px;">
                                    <div style="font-size: 0.68rem; color: #60a5fa; font-weight: 700; text-transform: uppercase;">Issued</div>
                                    <div style="font-size: 1.15rem; font-weight: 800; color: #fff;">${cat.issued}</div>
                                </div>
                            </div>

                            <div style="background: rgba(255,255,255,0.06); height: 5px; border-radius: 3px; overflow: hidden; margin-bottom: 0.4rem;">
                                <div style="background: var(--gold); height: 100%; width: ${catAvailPct}%;"></div>
                            </div>
                            <div style="font-size: 0.72rem; color: var(--muted); text-align: right;">
                                ${catAvailPct}% available
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        // Sync Category Dropdowns across modals and filters
        loadBandCategoryDropdowns(data.categoryBreakdown);

        // Populate Color dropdown in filter
        const colorFilter = document.getElementById('bandFilterColor');
        if (colorFilter && data.colorBreakdown) {
            const curVal = colorFilter.value;
            colorFilter.innerHTML = '<option value="all">All Colors</option>' + data.colorBreakdown.map(c => `
                <option value="${escapeHtml(c.color_name)}" ${c.color_name === curVal ? 'selected' : ''}>${escapeHtml(c.color_name)} (${c.total})</option>
            `).join('');
        }

        // Render Color Picker Grid for Stock In
        const pickerGrid = document.getElementById('bandStockColorPickerGrid');
        if (pickerGrid && data.palette) {
            pickerGrid.innerHTML = data.palette.map((p, idx) => `
                <label style="display:flex; align-items:center; gap:6px; padding:6px 8px; border:1px solid ${selectedStockColor.hex === p.hex ? 'var(--gold)' : 'rgba(255,255,255,0.1)'}; background:${selectedStockColor.hex === p.hex ? 'rgba(229,184,105,0.15)' : 'rgba(255,255,255,0.03)'}; border-radius:8px; cursor:pointer; font-size:0.75rem; color:#fff;" onclick="selectStockInColor('${p.hex}', '${escapeHtml(p.name)}')">
                    <span style="width:12px; height:12px; border-radius:50%; background:${p.hex}; flex-shrink:0;"></span>
                    <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(p.name)}</span>
                </label>
            `).join('');
        }

        // Cache available & issued items for quick issue/return modals
        fetchAuth('/api/admin/bands/items?status=available&limit=100').then(r => r.json()).then(d => {
            bandAvailableItems = d.items || [];
        }).catch(() => {});

        fetchAuth('/api/admin/bands/items?status=issued&limit=100').then(r => r.json()).then(d => {
            bandIssuedItems = d.items || [];
        }).catch(() => {});

    } catch (e) {
        console.error('Error in loadBandSummary:', e);
    }
}

// Load Master Band List with Filters
async function loadBandItemsList() {
    const tbody = document.getElementById('bandMasterTableBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--muted); padding: 2rem 0;">Searching master inventory...</td></tr>';

    const search = document.getElementById('bandFilterSearch')?.value || '';
    const status = document.getElementById('bandFilterStatus')?.value || 'all';
    const color = document.getElementById('bandFilterColor')?.value || 'all';
    const category = document.getElementById('bandFilterCategory')?.value || 'all';

    const params = new URLSearchParams({
        search,
        status,
        color_name: color,
        category,
        limit: '200'
    });

    try {
        const res = await fetchAuth(`/api/admin/bands/items?${params.toString()}`);
        if (!res.ok) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--red); padding: 2rem 0;">Failed to load bands.</td></tr>';
            return;
        }

        const data = await res.json();
        const items = data.items || [];

        if (items.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--muted); padding: 2.5rem 0;">No matching wristbands found.</td></tr>';
            return;
        }

        tbody.innerHTML = items.map(b => {
            let statusBadge = '';
            if (b.status === 'available') {
                statusBadge = `<span style="background: rgba(16,185,129,0.15); color: #10B981; border: 1px solid rgba(16,185,129,0.3); font-weight: 700; font-size: 0.75rem; padding: 3px 10px; border-radius: 20px;">🟢 Available</span>`;
            } else if (b.status === 'issued') {
                statusBadge = `<span style="background: rgba(59,130,246,0.15); color: #60a5fa; border: 1px solid rgba(59,130,246,0.3); font-weight: 700; font-size: 0.75rem; padding: 3px 10px; border-radius: 20px;">🔵 Issued (Active)</span>`;
            } else if (b.status === 'damaged') {
                statusBadge = `<span style="background: rgba(245,158,11,0.15); color: #fbbf24; border: 1px solid rgba(245,158,11,0.3); font-weight: 700; font-size: 0.75rem; padding: 3px 10px; border-radius: 20px;">🟠 Damaged</span>`;
            } else if (b.status === 'lost') {
                statusBadge = `<span style="background: rgba(239,68,68,0.15); color: #f87171; border: 1px solid rgba(239,68,68,0.3); font-weight: 700; font-size: 0.75rem; padding: 3px 10px; border-radius: 20px;">🔴 Lost</span>`;
            } else {
                statusBadge = `<span style="background: rgba(255,255,255,0.08); color: var(--muted); border: 1px solid var(--border); font-weight: 700; font-size: 0.75rem; padding: 3px 10px; border-radius: 20px;">⚪ Retired</span>`;
            }

            return `
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.04);">
                    <td style="padding: 0.85rem 1.25rem;">
                        <span style="font-family: monospace; font-weight: 800; color: #fff; font-size: 0.95rem; background: rgba(255,255,255,0.05); padding: 3px 8px; border-radius: 6px; border: 1px solid var(--border);">${escapeHtml(b.band_code)}</span>
                    </td>
                    <td style="padding: 0.85rem 1.25rem;">
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span style="width: 12px; height: 12px; border-radius: 50%; background: ${b.color_hex};"></span>
                            <div>
                                <div style="font-weight: 600; color: #fff; font-size: 0.85rem;">${escapeHtml(b.color_name)}</div>
                                <div style="font-size: 0.72rem; color: var(--muted);">${escapeHtml(b.category || 'Standard')}</div>
                            </div>
                        </div>
                    </td>
                    <td style="padding: 0.85rem 1.25rem;">${statusBadge}</td>
                    <td style="padding: 0.85rem 1.25rem;">
                        ${b.current_holder_name ? `
                            <div style="font-weight: 700; color: var(--gold); font-size: 0.88rem;">${escapeHtml(b.current_holder_name)}</div>
                            <div style="font-size: 0.75rem; color: var(--muted); font-family: monospace;">${escapeHtml(b.current_order_number || '')}</div>
                        ` : `<span style="color: var(--muted); font-size: 0.82rem;">—</span>`}
                    </td>
                    <td style="padding: 0.85rem 1.25rem; text-align: center;">
                        <span style="font-weight: 700; color: #fff; font-size: 0.88rem;">${b.total_uses || 0}</span>
                    </td>
                    <td style="padding: 0.85rem 1.25rem;">
                        <span style="color: #bbb; font-size: 0.8rem;">${escapeHtml(b.notes || '—')}</span>
                    </td>
                    <td style="padding: 0.85rem 1.25rem; text-align: right;">
                        <div style="display: inline-flex; gap: 6px; align-items: center;">
                            ${b.status === 'available' ? `
                                <button type="button" class="btn" onclick="openBandIssueModalForCode('${escapeHtml(b.band_code)}')" style="background: rgba(16,185,129,0.15); border: 1px solid rgba(16,185,129,0.4); color: #10B981; padding: 4px 10px; border-radius: 6px; font-size: 0.75rem; font-weight: 700; cursor: pointer;">Issue</button>
                            ` : ''}
                            ${b.status === 'issued' ? `
                                <button type="button" class="btn" onclick="openBandReturnModalForCode('${escapeHtml(b.band_code)}')" style="background: rgba(229,184,105,0.15); border: 1px solid rgba(229,184,105,0.4); color: var(--gold); padding: 4px 10px; border-radius: 6px; font-size: 0.75rem; font-weight: 700; cursor: pointer;">Return</button>
                            ` : ''}
                            ${b.status === 'damaged' || b.status === 'lost' || b.status === 'retired' ? `
                                <button type="button" class="btn" onclick="restoreBandItem(${b.id})" style="background: rgba(59,130,246,0.15); border: 1px solid rgba(59,130,246,0.4); color: #60a5fa; padding: 4px 10px; border-radius: 6px; font-size: 0.75rem; font-weight: 700; cursor: pointer;">Restore</button>
                            ` : ''}
                            <button type="button" class="btn" onclick='openBandEditModal(${JSON.stringify(b)})' style="background: transparent; border: 1px solid var(--border); color: var(--muted); padding: 4px 8px; border-radius: 6px; font-size: 0.75rem; cursor: pointer;" title="Edit details">✏️</button>
                            ${b.status !== 'retired' ? `
                                <button type="button" class="btn" onclick="retireBandItem(${b.id}, '${escapeHtml(b.band_code)}')" style="background: transparent; border: 1px solid rgba(239,68,68,0.25); color: #f87171; padding: 4px 8px; border-radius: 6px; font-size: 0.75rem; cursor: pointer;" title="Stock Out / Retire">📤</button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    } catch (e) {
        console.error('Error in loadBandItemsList:', e);
        tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--red); padding: 2rem 0;">Error fetching wristband items.</td></tr>';
    }
}

// Load Movement Audit Trail
async function loadBandTransactionsList() {
    const tbody = document.getElementById('bandMovementsTableBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--muted); padding: 2rem 0;">Loading transactions...</td></tr>';

    const search = document.getElementById('bandMovementSearch')?.value || '';
    const type = document.getElementById('bandMovementTypeFilter')?.value || 'all';
    const date = document.getElementById('bandMovementDateFilter')?.value || '';

    const params = new URLSearchParams({
        search,
        type,
        startDate: date,
        endDate: date,
        limit: '150'
    });

    try {
        const res = await fetchAuth(`/api/admin/bands/transactions?${params.toString()}`);
        if (!res.ok) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--red); padding: 2rem 0;">Failed to load transactions.</td></tr>';
            return;
        }

        const data = await res.json();
        const txs = data.transactions || [];

        if (txs.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--muted); padding: 2.5rem 0;">No movement records found.</td></tr>';
            return;
        }

        tbody.innerHTML = txs.map(t => {
            let typeBadge = '';
            if (t.transaction_type === 'STOCK_IN') {
                typeBadge = `<span style="background: rgba(16,185,129,0.15); color: #10B981; border: 1px solid rgba(16,185,129,0.3); font-weight: 700; font-size: 0.75rem; padding: 2px 8px; border-radius: 12px;">📥 Stock In</span>`;
            } else if (t.transaction_type === 'ISSUE') {
                typeBadge = `<span style="background: rgba(59,130,246,0.15); color: #60a5fa; border: 1px solid rgba(59,130,246,0.3); font-weight: 700; font-size: 0.75rem; padding: 2px 8px; border-radius: 12px;">⚡ Issued</span>`;
            } else if (t.transaction_type === 'RETURN') {
                typeBadge = `<span style="background: rgba(229,184,105,0.15); color: var(--gold); border: 1px solid rgba(229,184,105,0.3); font-weight: 700; font-size: 0.75rem; padding: 2px 8px; border-radius: 12px;">↩️ Returned</span>`;
            } else if (t.transaction_type === 'DAMAGED') {
                typeBadge = `<span style="background: rgba(245,158,11,0.15); color: #fbbf24; border: 1px solid rgba(245,158,11,0.3); font-weight: 700; font-size: 0.75rem; padding: 2px 8px; border-radius: 12px;">⚠️ Damaged</span>`;
            } else if (t.transaction_type === 'LOST') {
                typeBadge = `<span style="background: rgba(239,68,68,0.15); color: #f87171; border: 1px solid rgba(239,68,68,0.3); font-weight: 700; font-size: 0.75rem; padding: 2px 8px; border-radius: 12px;">🔴 Lost</span>`;
            } else if (t.transaction_type === 'STOCK_OUT') {
                typeBadge = `<span style="background: rgba(255,255,255,0.08); color: var(--muted); border: 1px solid var(--border); font-weight: 700; font-size: 0.75rem; padding: 2px 8px; border-radius: 12px;">📤 Stock Out</span>`;
            } else {
                typeBadge = `<span style="background: rgba(139,92,246,0.15); color: #c084fc; border: 1px solid rgba(139,92,246,0.3); font-weight: 700; font-size: 0.75rem; padding: 2px 8px; border-radius: 12px;">🔄 Status Change</span>`;
            }

            return `
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.04);">
                    <td style="padding: 0.85rem 1.25rem; font-size: 0.8rem; color: var(--muted); white-space: nowrap;">
                        ${escapeHtml(t.created_at || '—')}
                    </td>
                    <td style="padding: 0.85rem 1.25rem;">
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span style="width: 10px; height: 10px; border-radius: 50%; background: ${t.color_hex};"></span>
                            <span style="font-family: monospace; font-weight: 800; color: #fff;">${escapeHtml(t.band_code)}</span>
                        </div>
                    </td>
                    <td style="padding: 0.85rem 1.25rem;">${typeBadge}</td>
                    <td style="padding: 0.85rem 1.25rem;">
                        ${t.customer_name ? `
                            <div style="font-weight: 600; color: #fff; font-size: 0.85rem;">${escapeHtml(t.customer_name)}</div>
                            <div style="font-size: 0.72rem; color: var(--gold); font-family: monospace;">${escapeHtml(t.order_number || (t.booking_id ? '#' + t.booking_id : ''))}</div>
                        ` : `<span style="color: var(--muted); font-size: 0.8rem;">—</span>`}
                    </td>
                    <td style="padding: 0.85rem 1.25rem; font-size: 0.82rem; color: #bbb;">
                        ${escapeHtml(t.staff_name || 'System')}
                    </td>
                    <td style="padding: 0.85rem 1.25rem; font-size: 0.8rem; color: var(--muted);">
                        ${escapeHtml(t.notes || '—')}
                    </td>
                </tr>
            `;
        }).join('');
    } catch (e) {
        console.error('Error in loadBandTransactionsList:', e);
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--red); padding: 2rem 0;">Error fetching movement records.</td></tr>';
    }
}

// Search Debouncers
window.debounceBandMasterSearch = () => {
    clearTimeout(bandMasterSearchTimer);
    bandMasterSearchTimer = setTimeout(() => {
        loadBandItemsList();
    }, 300);
};

window.resetBandMasterFilters = () => {
    const s = document.getElementById('bandFilterSearch');
    const st = document.getElementById('bandFilterStatus');
    const c = document.getElementById('bandFilterColor');
    const cat = document.getElementById('bandFilterCategory');
    if (s) s.value = '';
    if (st) st.value = 'all';
    if (c) c.value = 'all';
    if (cat) cat.value = 'all';
    loadBandItemsList();
};

window.debounceBandMovementSearch = () => {
    clearTimeout(bandMovementSearchTimer);
    bandMovementSearchTimer = setTimeout(() => {
        loadBandTransactionsList();
    }, 300);
};

window.resetBandMovementFilters = () => {
    const s = document.getElementById('bandMovementSearch');
    const t = document.getElementById('bandMovementTypeFilter');
    const d = document.getElementById('bandMovementDateFilter');
    if (s) s.value = '';
    if (t) t.value = 'all';
    if (d) d.value = '';
    loadBandTransactionsList();
};

// Modal Operations: ISSUE
window.openBandIssueModal = () => {
    const modal = document.getElementById('bandIssueModal');
    if (modal) modal.style.display = 'flex';

    // Populate quick pick chips
    const picks = document.getElementById('bandIssueQuickPicks');
    if (picks) {
        picks.innerHTML = (bandAvailableItems || []).slice(0, 15).map(b => `
            <button type="button" onclick="selectQuickIssueBand('${escapeHtml(b.band_code)}')" style="background: rgba(255,255,255,0.06); border: 1px solid var(--border); color: #fff; font-family: monospace; font-size: 0.75rem; padding: 3px 8px; border-radius: 6px; cursor: pointer;">
                <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${b.color_hex}; margin-right:4px;"></span>
                ${escapeHtml(b.band_code)}
            </button>
        `).join('') || '<span style="color:var(--muted); font-size:0.75rem;">No available wristbands in stock.</span>';
    }
};

window.openBandIssueModalForCode = (code) => {
    window.openBandIssueModal();
    const input = document.getElementById('bandIssueCodeInput');
    if (input) input.value = code;
};

window.selectQuickIssueBand = (code) => {
    const input = document.getElementById('bandIssueCodeInput');
    if (input) input.value = code;
};

window.openBandIssueForBooking = (customerName, orderId, slotInfo) => {
    window.openBandIssueModal();
    const custInput = document.getElementById('bandIssueCustomerInput');
    const ordInput = document.getElementById('bandIssueOrderInput');
    const notesInput = document.getElementById('bandIssueNotesInput');
    if (custInput) custInput.value = customerName;
    if (ordInput) ordInput.value = orderId;
    if (notesInput) notesInput.value = slotInfo;
};

window.closeBandIssueModal = () => {
    const modal = document.getElementById('bandIssueModal');
    if (modal) modal.style.display = 'none';
};

window.submitBandIssueForm = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('bandIssueSubmitBtn');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Issuing...';

    const band_code = document.getElementById('bandIssueCodeInput')?.value.trim();
    const customer_name = document.getElementById('bandIssueCustomerInput')?.value.trim();
    const order_number = document.getElementById('bandIssueOrderInput')?.value.trim();
    const notes = document.getElementById('bandIssueNotesInput')?.value.trim();

    try {
        const res = await fetchAuth('/api/admin/bands/issue', {
            method: 'POST',
            body: JSON.stringify({ band_code, customer_name, order_number, notes })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            alert(data.error || 'Failed to issue wristband');
            return;
        }

        alert(`Wristband ${data.band_code} issued successfully to ${data.holder}!`);
        closeBandIssueModal();
        document.getElementById('bandIssueForm')?.reset();
        refreshBandInventoryData();
    } catch (err) {
        console.error('Issue band error:', err);
        alert('Server error while issuing wristband.');
    } finally {
        btn.disabled = false;
        btn.textContent = origText;
    }
};

// Modal Operations: RETURN
window.openBandReturnModal = () => {
    const modal = document.getElementById('bandReturnModal');
    if (modal) modal.style.display = 'flex';

    const picks = document.getElementById('bandReturnQuickPicks');
    if (picks) {
        picks.innerHTML = (bandIssuedItems || []).slice(0, 15).map(b => `
            <button type="button" onclick="selectQuickReturnBand('${escapeHtml(b.band_code)}')" style="background: rgba(59,130,246,0.12); border: 1px solid rgba(59,130,246,0.3); color: #60a5fa; font-family: monospace; font-size: 0.75rem; padding: 3px 8px; border-radius: 6px; cursor: pointer;">
                <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${b.color_hex}; margin-right:4px;"></span>
                ${escapeHtml(b.band_code)} (${escapeHtml(b.current_holder_name || 'Active')})
            </button>
        `).join('') || '<span style="color:var(--muted); font-size:0.75rem;">No wristbands currently issued.</span>';
    }
};

window.openBandReturnModalForCode = (code) => {
    window.openBandReturnModal();
    const input = document.getElementById('bandReturnCodeInput');
    if (input) input.value = code;
};

window.selectQuickReturnBand = (code) => {
    const input = document.getElementById('bandReturnCodeInput');
    if (input) input.value = code;
};

window.closeBandReturnModal = () => {
    const modal = document.getElementById('bandReturnModal');
    if (modal) modal.style.display = 'none';
};

window.submitBandReturnForm = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('bandReturnSubmitBtn');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Returning...';

    const band_code = document.getElementById('bandReturnCodeInput')?.value.trim();
    const conditionRadio = document.querySelector('input[name="bandReturnCondition"]:checked');
    const condition = conditionRadio ? conditionRadio.value : 'good';
    const notes = document.getElementById('bandReturnNotesInput')?.value.trim();

    try {
        const res = await fetchAuth('/api/admin/bands/return', {
            method: 'POST',
            body: JSON.stringify({ band_code, condition, notes })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            alert(data.error || 'Failed to return wristband');
            return;
        }

        alert(`Wristband ${data.band_code} returned (Status: ${data.status.toUpperCase()})!`);
        closeBandReturnModal();
        document.getElementById('bandReturnForm')?.reset();
        refreshBandInventoryData();
    } catch (err) {
        console.error('Return band error:', err);
        alert('Server error while returning wristband.');
    } finally {
        btn.disabled = false;
        btn.textContent = origText;
    }
};

// Modal Operations: STOCK IN (Single / Bulk)
window.openBandStockInModal = () => {
    const modal = document.getElementById('bandStockInModal');
    if (modal) modal.style.display = 'flex';
};

window.closeBandStockInModal = () => {
    const modal = document.getElementById('bandStockInModal');
    if (modal) modal.style.display = 'none';
};

window.setBandStockMode = (mode) => {
    const singleFields = document.getElementById('bandStockSingleFields');
    const bulkFields = document.getElementById('bandStockBulkFields');
    const btnSingle = document.getElementById('bandStockModeSingle');
    const btnBulk = document.getElementById('bandStockModeBulk');

    if (mode === 'single') {
        if (singleFields) singleFields.style.display = 'block';
        if (bulkFields) bulkFields.style.display = 'none';
        btnSingle.style.background = 'rgba(229,184,105,0.15)';
        btnSingle.style.color = 'var(--gold)';
        btnBulk.style.background = 'transparent';
        btnBulk.style.color = 'var(--muted)';
    } else {
        if (singleFields) singleFields.style.display = 'none';
        if (bulkFields) bulkFields.style.display = 'block';
        btnBulk.style.background = 'rgba(229,184,105,0.15)';
        btnBulk.style.color = 'var(--gold)';
        btnSingle.style.background = 'transparent';
        btnSingle.style.color = 'var(--muted)';
    }
};

window.openColorStockActionModal = (hex, name) => {
    selectedStockColor = { hex, name };
    window.setBandStockMode('bulk');
    const prefixInput = document.getElementById('bandStockBulkPrefix');
    if (prefixInput) {
        const shortCode = name.split('/')[0].trim().toUpperCase().substring(0, 4);
        prefixInput.value = `BND-${shortCode}`;
    }
    window.openBandStockInModal();
    loadBandSummary();
};

window.selectStockInColor = (hex, name) => {
    selectedStockColor = { hex, name };
    // update prefix suggestion in bulk mode
    const prefixInput = document.getElementById('bandStockBulkPrefix');
    if (prefixInput) {
        const shortCode = name.split('/')[0].trim().toUpperCase().substring(0, 4);
        prefixInput.value = `BND-${shortCode}`;
    }
    loadBandSummary(); // re-highlights color picker chip
};

window.submitBandStockInForm = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('bandStockInSubmitBtn');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Processing...';

    const isBulk = (document.getElementById('bandStockBulkFields')?.style.display !== 'none');
    const category = document.getElementById('bandStockCategory')?.value || 'Standard';

    try {
        if (isBulk) {
            const prefix = document.getElementById('bandStockBulkPrefix')?.value.trim();
            const startingNumber = parseInt(document.getElementById('bandStockBulkStart')?.value, 10) || 1;
            const count = parseInt(document.getElementById('bandStockBulkCount')?.value, 10) || 10;
            const notes = document.getElementById('bandStockNotes')?.value.trim();

            const res = await fetchAuth('/api/admin/bands/bulk-create', {
                method: 'POST',
                body: JSON.stringify({
                    prefix,
                    startingNumber,
                    count,
                    color_name: selectedStockColor.name,
                    color_hex: selectedStockColor.hex,
                    category,
                    notes
                })
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                alert(data.error || 'Failed to bulk generate wristbands');
                return;
            }
            alert(`Batch complete! Successfully generated and stocked in ${data.createdCount} wristbands.`);
        } else {
            const band_code = document.getElementById('bandStockSingleCode')?.value.trim();
            const notes = document.getElementById('bandStockNotes')?.value.trim();

            const res = await fetchAuth('/api/admin/bands/create', {
                method: 'POST',
                body: JSON.stringify({
                    band_code,
                    color_name: selectedStockColor.name,
                    color_hex: selectedStockColor.hex,
                    category,
                    notes
                })
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                alert(data.error || 'Failed to create band');
                return;
            }
            alert(`Wristband '${data.band_code}' stocked in successfully!`);
        }

        closeBandStockInModal();
        document.getElementById('bandStockInForm')?.reset();
        refreshBandInventoryData();
    } catch (err) {
        console.error('Stock in error:', err);
        alert('Server error while stocking in wristbands.');
    } finally {
        btn.disabled = false;
        btn.textContent = origText;
    }
};

// Modal Operations: EDIT
window.openBandEditModal = (band) => {
    const modal = document.getElementById('bandEditModal');
    if (!modal) return;
    document.getElementById('bandEditId').value = band.id;
    document.getElementById('bandEditCode').value = band.band_code;
    document.getElementById('bandEditStatus').value = band.status;
    document.getElementById('bandEditCategory').value = band.category || 'Standard';
    document.getElementById('bandEditNotes').value = band.notes || '';
    modal.style.display = 'flex';
};

window.closeBandEditModal = () => {
    const modal = document.getElementById('bandEditModal');
    if (modal) modal.style.display = 'none';
};

window.submitBandEditForm = async (e) => {
    e.preventDefault();
    const id = document.getElementById('bandEditId')?.value;
    const band_code = document.getElementById('bandEditCode')?.value.trim();
    const status = document.getElementById('bandEditStatus')?.value;
    const category = document.getElementById('bandEditCategory')?.value;
    const notes = document.getElementById('bandEditNotes')?.value.trim();

    try {
        const res = await fetchAuth(`/api/admin/bands/${id}`, {
            method: 'PUT',
            body: JSON.stringify({ band_code, status, category, notes })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            alert(data.error || 'Failed to update band');
            return;
        }
        alert('Wristband details updated.');
        closeBandEditModal();
        refreshBandInventoryData();
    } catch (err) {
        console.error('Update band error:', err);
        alert('Server error updating wristband.');
    }
};

window.retireBandItem = async (id, code) => {
    if (!confirm(`Are you sure you want to retire / stock-out wristband '${code}' from active inventory?`)) return;
    const reason = prompt('Reason for retirement / write-off:', 'Worn out / Discarded');
    if (reason === null) return;

    try {
        const res = await fetchAuth('/api/admin/bands/retire', {
            method: 'POST',
            body: JSON.stringify({ band_id: id, reason })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            alert(data.error || 'Failed to retire band');
            return;
        }
        alert(`Wristband '${code}' retired from active inventory.`);
        refreshBandInventoryData();
    } catch (e) {
        console.error(e);
        alert('Failed to retire band.');
    }
};

window.restoreBandItem = async (id) => {
    if (!confirm('Restore this wristband back to available in-stock inventory?')) return;
    try {
        const res = await fetchAuth('/api/admin/bands/restore', {
            method: 'POST',
            body: JSON.stringify({ band_id: id })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            alert(data.error || 'Failed to restore band');
            return;
        }
        alert('Wristband restored to available inventory.');
        refreshBandInventoryData();
    } catch (e) {
        console.error(e);
        alert('Failed to restore band.');
    }
};

// Initial listener for Band Inventory sidebar tab
document.getElementById('nav-band-inventory')?.addEventListener('click', () => {
    loadBandSummary();
});

// =========================================================================
// BAND OFFER / CATEGORY MANAGEMENT
// =========================================================================

let cachedBandCategories = [];

async function loadBandCategoriesList() {
    const container = document.getElementById('bandCategoriesListContainer');
    if (!container) return;

    container.innerHTML = '<div style="text-align: center; color: var(--muted); padding: 2rem 0;">Loading offer tiers...</div>';

    try {
        const res = await fetchAuth('/api/admin/bands/categories');
        if (!res.ok) {
            container.innerHTML = '<div style="color: var(--red); text-align: center; padding: 1.5rem 0;">Failed to load offer tiers.</div>';
            return;
        }

        const list = await res.json();
        cachedBandCategories = list || [];

        // Also fetch breakdown from summary to display live band counts on each tier
        const sumRes = await fetchAuth('/api/admin/bands/summary');
        const sumData = sumRes.ok ? await sumRes.json() : {};
        const breakdownMap = {};
        (sumData.categoryBreakdown || []).forEach(b => {
            breakdownMap[b.category] = b;
        });

        if (list.length === 0) {
            container.innerHTML = '<div style="color: var(--muted); text-align: center; padding: 2rem 0;">No offer tiers created. Add one on the left!</div>';
            return;
        }

        container.innerHTML = `
            <div style="display: flex; flex-direction: column; gap: 10px;">
                ${list.map(cat => {
                    const stats = breakdownMap[cat.name] || { total: 0, available: 0, issued: 0 };
                    const isProtected = ['Standard'].includes(cat.name);
                    const badgeColor = cat.badge_color || '#E5B869';

                    return `
                        <div style="background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-left: 4px solid ${badgeColor}; border-radius: 10px; padding: 1rem 1.25rem; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;">
                            <div style="flex: 1; min-width: 200px;">
                                <div style="display: flex; align-items: center; gap: 8px;">
                                    <span style="font-weight: 700; color: #fff; font-size: 1rem;">${escapeHtml(cat.name)}</span>
                                    <span style="background: ${badgeColor}22; color: ${badgeColor}; border: 1px solid ${badgeColor}44; font-size: 0.7rem; font-weight: 700; padding: 2px 7px; border-radius: 6px;">Offer Tier</span>
                                </div>
                                <div style="color: var(--muted); font-size: 0.8rem; margin-top: 3px;">
                                    ${escapeHtml(cat.description || 'Active wristband tier')}
                                </div>
                            </div>

                            <div style="display: flex; align-items: center; gap: 16px;">
                                <div style="display: flex; gap: 12px; font-size: 0.82rem; text-align: right;">
                                    <div>
                                        <div style="font-size: 0.68rem; color: var(--muted); text-transform: uppercase;">Total</div>
                                        <div style="font-weight: 700; color: #fff;">${stats.total}</div>
                                    </div>
                                    <div>
                                        <div style="font-size: 0.68rem; color: #10B981; text-transform: uppercase;">Stock</div>
                                        <div style="font-weight: 700; color: #10B981;">${stats.available}</div>
                                    </div>
                                    <div>
                                        <div style="font-size: 0.68rem; color: #60a5fa; text-transform: uppercase;">Issued</div>
                                        <div style="font-weight: 700; color: #60a5fa;">${stats.issued}</div>
                                    </div>
                                </div>

                                <div>
                                    ${!isProtected && cat.id ? `
                                        <button type="button" class="btn" onclick="deleteBandCategory(${cat.id}, '${escapeHtml(cat.name)}')" style="background: transparent; border: 1px solid rgba(239,68,68,0.3); color: #f87171; padding: 4px 10px; border-radius: 6px; font-size: 0.75rem; cursor: pointer;">
                                            Delete
                                        </button>
                                    ` : `<span style="font-size: 0.72rem; color: var(--muted); font-style: italic;">Default</span>`}
                                </div>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;

        loadBandCategoryDropdowns(list);

    } catch (e) {
        console.error('Error loading band categories:', e);
        container.innerHTML = '<div style="color: var(--red); text-align: center; padding: 1.5rem 0;">Error loading offer categories.</div>';
    }
}

// Update all Category dropdowns in Stock In modal, Edit modal, and Filter bar
function loadBandCategoryDropdowns(categories) {
    const list = categories || cachedBandCategories || [];
    const catNames = list.map(c => typeof c === 'string' ? c : (c.name || c.category)).filter(Boolean);
    const uniqueNames = Array.from(new Set(['Standard', ...catNames]));

    // 1. Filter dropdown
    const filterSelect = document.getElementById('bandFilterCategory');
    if (filterSelect) {
        const curVal = filterSelect.value || 'all';
        filterSelect.innerHTML = '<option value="all">All Categories</option>' + uniqueNames.map(name => `
            <option value="${escapeHtml(name)}" ${name === curVal ? 'selected' : ''}>${escapeHtml(name)}</option>
        `).join('');
    }

    // 2. Stock In modal dropdown
    const stockSelect = document.getElementById('bandStockCategory');
    if (stockSelect) {
        const curStockVal = stockSelect.value || 'Standard';
        stockSelect.innerHTML = uniqueNames.map(name => `
            <option value="${escapeHtml(name)}" ${name === curStockVal ? 'selected' : ''}>${escapeHtml(name)}</option>
        `).join('');
    }

    // 3. Edit modal dropdown
    const editSelect = document.getElementById('bandEditCategory');
    if (editSelect) {
        const curEditVal = editSelect.value || 'Standard';
        editSelect.innerHTML = uniqueNames.map(name => `
            <option value="${escapeHtml(name)}" ${name === curEditVal ? 'selected' : ''}>${escapeHtml(name)}</option>
        `).join('');
    }
}

window.submitAddBandCategoryForm = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('addBandCatSubmitBtn');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Saving...';

    const name = document.getElementById('newBandCatName')?.value.trim();
    const description = document.getElementById('newBandCatDesc')?.value.trim();
    const badge_color = document.getElementById('newBandCatColor')?.value || '#E5B869';

    try {
        const res = await fetchAuth('/api/admin/bands/categories', {
            method: 'POST',
            body: JSON.stringify({ name, description, badge_color })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            alert(data.error || 'Failed to create category');
            return;
        }

        alert(`Offer / Category '${name}' created successfully!`);
        document.getElementById('addBandCategoryForm').reset();
        loadBandCategoriesList();
        loadBandSummary();
    } catch (err) {
        console.error(err);
        alert('Server error creating category.');
    } finally {
        btn.disabled = false;
        btn.textContent = origText;
    }
};

window.deleteBandCategory = async (id, name) => {
    if (!confirm(`Are you sure you want to delete the offer tier '${name}'? Existing wristbands with this category will remain unchanged.`)) return;

    try {
        const res = await fetchAuth(`/api/admin/bands/categories/${id}`, { method: 'DELETE' });
        const data = await res.json();
        if (!res.ok || !data.success) {
            alert(data.error || 'Failed to delete category');
            return;
        }
        alert(`Offer tier '${name}' deleted.`);
        loadBandCategoriesList();
        loadBandSummary();
    } catch (e) {
        console.error(e);
        alert('Failed to delete category.');
    }
};

// =========================================================================
// TIME SLOTS & WRISTBAND COLOR CODE MANAGEMENT
// =========================================================================

let cachedAdminSlots = [];

window.switchSlotSubTab = (tab) => {
    const manageView = document.getElementById('slotView-manage');
    const blockView = document.getElementById('slotView-block');
    const manageBtn = document.getElementById('slotSubTab-manage');
    const blockBtn = document.getElementById('slotSubTab-block');

    if (tab === 'manage') {
        if (manageView) manageView.style.display = 'block';
        if (blockView) blockView.style.display = 'none';

        if (manageBtn) {
            manageBtn.style.background = 'rgba(229,184,105,0.15)';
            manageBtn.style.color = 'var(--gold)';
            manageBtn.style.borderColor = 'rgba(229,184,105,0.4)';
        }
        if (blockBtn) {
            blockBtn.style.background = 'transparent';
            blockBtn.style.color = 'var(--muted)';
            blockBtn.style.borderColor = 'transparent';
        }
        loadAdminTimeSlots();
    } else {
        if (manageView) manageView.style.display = 'none';
        if (blockView) blockView.style.display = 'block';

        if (blockBtn) {
            blockBtn.style.background = 'rgba(239,68,68,0.15)';
            blockBtn.style.color = '#f87171';
            blockBtn.style.borderColor = 'rgba(239,68,68,0.4)';
        }
        if (manageBtn) {
            manageBtn.style.background = 'transparent';
            manageBtn.style.color = 'var(--muted)';
            manageBtn.style.borderColor = 'transparent';
        }
        if (typeof initBlockSlotForm === 'function') initBlockSlotForm();
        if (typeof loadBlockedSlotsList === 'function') loadBlockedSlotsList();
    }
};

// Selection set for bulk operations
let selectedSlotIds = new Set();

function updateBulkDeleteToolbar() {
    const btn = document.getElementById('btnBulkDeleteSlots');
    const countDisplay = document.getElementById('selectedSlotsCountDisplay');
    const masterCheckbox = document.getElementById('selectAllSlotsCheckbox');

    const count = selectedSlotIds.size;
    if (countDisplay) countDisplay.textContent = count;

    if (btn) {
        btn.style.display = count > 0 ? 'inline-flex' : 'none';
    }

    if (masterCheckbox && cachedAdminSlots.length > 0) {
        masterCheckbox.checked = count === cachedAdminSlots.length;
        masterCheckbox.indeterminate = count > 0 && count < cachedAdminSlots.length;
    }
}

window.toggleSelectAllSlots = (isChecked) => {
    selectedSlotIds.clear();
    if (isChecked) {
        cachedAdminSlots.forEach(s => selectedSlotIds.add(s.id));
    }
    document.querySelectorAll('.slot-row-checkbox').forEach(cb => {
        cb.checked = isChecked;
    });
    updateBulkDeleteToolbar();
};

window.toggleSlotRowSelect = (id, isChecked) => {
    if (isChecked) {
        selectedSlotIds.add(id);
    } else {
        selectedSlotIds.delete(id);
    }
    updateBulkDeleteToolbar();
};

// Load and render all time slots with active color code badges
window.loadAdminTimeSlots = async () => {
    const tbody = document.getElementById('adminTimeSlotsTableBody');
    if (!tbody) return;

    selectedSlotIds.clear();
    updateBulkDeleteToolbar();

    tbody.innerHTML = `
        <tr>
            <td colspan="8" style="text-align: center; color: var(--muted); padding: 2.5rem 0;">
                Loading time slots &amp; wristband palette...
            </td>
        </tr>
    `;

    try {
        const res = await fetchAuth('/api/admin/slots');
        if (!res.ok) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" style="text-align: center; color: var(--red); padding: 2rem 0;">
                        Failed to load time slots.
                    </td>
                </tr>
            `;
            return;
        }

        const slots = await res.json();
        cachedAdminSlots = slots || [];

        if (slots.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" style="text-align: center; color: var(--muted); padding: 2.5rem 0;">
                        No time slots configured. Click "Add New Time Slot" to create one.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = slots.map((s, idx) => {
            const hex = s.resolved_hex || s.color || '#06B6D4';
            const colorName = s.resolved_color_name || s.color_name || 'Standard Band';
            
            // Badge style calculation (handles light colors like white/yellow)
            const style = (typeof getWristbandBadgeStyle === 'function') 
                ? getWristbandBadgeStyle(hex)
                : {
                    backgroundColor: `${hex}18`,
                    borderColor: `${hex}40`,
                    color: hex,
                    dotBorderColor: 'rgba(0,0,0,0.2)'
                };

            const isActive = s.active === 1;

            return `
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.05); transition: background 0.15s;" onmouseover="this.style.background='rgba(255,255,255,0.02)'" onmouseout="this.style.background='transparent'">
                    <td style="padding: 1rem 0.75rem 1rem 1.25rem; text-align: center;">
                        <input type="checkbox" class="slot-row-checkbox" value="${s.id}" onchange="toggleSlotRowSelect(${s.id}, this.checked)" style="cursor: pointer; width: 16px; height: 16px; accent-color: var(--gold);">
                    </td>

                    <td style="padding: 1rem 1rem; font-weight: 700; color: var(--muted); font-size: 0.8rem;">
                        #${idx + 1}
                    </td>

                    <td style="padding: 1rem 1.25rem;">
                        <span style="font-weight: 700; color: #fff; font-size: 0.95rem;">${escapeHtml(s.label)}</span>
                        ${s.sort_order ? `<span style="font-size: 0.72rem; color: var(--muted); margin-left: 6px;">(order: ${s.sort_order})</span>` : ''}
                    </td>

                    <td style="padding: 1rem 1.25rem;">
                        <div style="display: inline-flex; align-items: center; gap: 8px; padding: 4px 10px; border-radius: 20px; font-weight: 700; font-size: 0.78rem; background: ${style.backgroundColor}; border: 1px solid ${style.borderColor}; color: ${style.color};">
                            <span style="width: 10px; height: 10px; border-radius: 50%; background: ${hex}; border: 1px solid ${style.dotBorderColor};"></span>
                            <span>${escapeHtml(colorName)}</span>
                            <span style="font-family: monospace; font-size: 0.7rem; opacity: 0.85;">(${hex})</span>
                        </div>
                    </td>

                    <td style="padding: 1rem 1.25rem;">
                        ${s.remark ? `
                            <span style="background: rgba(229,184,105,0.1); border: 1px solid rgba(229,184,105,0.25); color: var(--gold); font-size: 0.75rem; font-weight: 600; padding: 2px 8px; border-radius: 6px;">
                                ${escapeHtml(s.remark)}
                            </span>
                        ` : `<span style="color: var(--muted); font-size: 0.78rem;">Regular</span>`}
                    </td>

                    <td style="padding: 1rem 1.25rem; color: var(--muted); font-size: 0.82rem;">
                        ${s.start_hour ?? '-'}h &rarr; ${s.end_hour ?? '-'}h
                    </td>

                    <td style="padding: 1rem 1.25rem;">
                        <button type="button" onclick="toggleSlotStatus(${s.id}, ${s.active})" style="background: ${isActive ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)'}; color: ${isActive ? '#10B981' : '#f87171'}; border: 1px solid ${isActive ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'}; font-size: 0.75rem; font-weight: 700; padding: 3px 10px; border-radius: 20px; cursor: pointer;">
                            ${isActive ? '● Active' : '○ Disabled'}
                        </button>
                    </td>

                    <td style="padding: 1rem 1.25rem; text-align: right;">
                        <div style="display: flex; gap: 6px; justify-content: flex-end;">
                            <button type="button" class="btn" onclick="openSlotEditorModal(${s.id})" style="background: rgba(255,255,255,0.06); border: 1px solid var(--border); color: #fff; padding: 4px 10px; border-radius: 6px; font-size: 0.78rem; cursor: pointer;">
                                Edit
                            </button>
                            <button type="button" class="btn" onclick="deleteTimeSlotItem(${s.id}, '${escapeHtml(s.label)}')" style="background: transparent; border: 1px solid rgba(239,68,68,0.3); color: #f87171; padding: 4px 10px; border-radius: 6px; font-size: 0.78rem; cursor: pointer;">
                                Delete
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

    } catch (e) {
        console.error('Error loading time slots:', e);
        tbody.innerHTML = `
            <tr>
                <td colspan="8" style="text-align: center; color: var(--red); padding: 2rem 0;">
                    Error connecting to slots API.
                </td>
            </tr>
        `;
    }
};

// Render quick preset palette chips inside the editor modal
function renderSlotEditorPaletteChips() {
    const container = document.getElementById('slotEditorPaletteChips');
    if (!container) return;

    const palette = (typeof WRISTBAND_PALETTE !== 'undefined') ? WRISTBAND_PALETTE : [];
    container.innerHTML = palette.map(p => {
        const hex = p.hex;
        const name = p.name;
        return `
            <button type="button" onclick="applySlotPalettePreset('${hex}', '${escapeHtml(name)}')" style="display: inline-flex; align-items: center; gap: 6px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1); border-radius: 8px; padding: 4px 8px; font-size: 0.72rem; color: #fff; cursor: pointer; transition: all 0.15s;" onmouseover="this.style.borderColor='${hex}'" onmouseout="this.style.borderColor='rgba(255,255,255,0.1)'">
                <span style="width: 10px; height: 10px; border-radius: 50%; background: ${hex}; border: 1px solid rgba(0,0,0,0.3);"></span>
                <span>${escapeHtml(name)}</span>
            </button>
        `;
    }).join('');
}

window.applySlotPalettePreset = (hex, name) => {
    const picker = document.getElementById('slotEditorColorPicker');
    const hexInput = document.getElementById('slotEditorColorHex');
    const nameInput = document.getElementById('slotEditorColorName');

    if (picker) picker.value = hex;
    if (hexInput) hexInput.value = hex;
    if (nameInput) nameInput.value = name;

    updateSlotEditorLivePreview(hex, name);
};

window.handleSlotColorPickerChange = (val) => {
    const hexInput = document.getElementById('slotEditorColorHex');
    if (hexInput) hexInput.value = val.toUpperCase();
    const nameInput = document.getElementById('slotEditorColorName');
    const curName = nameInput ? nameInput.value : 'Custom Band';
    updateSlotEditorLivePreview(val, curName);
};

window.handleSlotColorHexInput = (val) => {
    const clean = val.trim();
    if (/^#[0-9A-Fa-f]{6}$/.test(clean)) {
        const picker = document.getElementById('slotEditorColorPicker');
        if (picker) picker.value = clean;
    }
    const nameInput = document.getElementById('slotEditorColorName');
    updateSlotEditorLivePreview(clean, nameInput ? nameInput.value : 'Custom Band');
};

window.handleSlotColorNameInput = (val) => {
    const hexInput = document.getElementById('slotEditorColorHex');
    // Check if typed name resolves to a known color
    if (typeof resolveColorNameToHex === 'function') {
        const found = resolveColorNameToHex(val);
        if (found) {
            if (hexInput) hexInput.value = found;
            const picker = document.getElementById('slotEditorColorPicker');
            if (picker) picker.value = found;
        }
    }
    updateSlotEditorLivePreview(hexInput ? hexInput.value : '#06B6D4', val);
};

function updateSlotEditorLivePreview(hex, name) {
    const badge = document.getElementById('slotEditorLiveBadge');
    const dot = document.getElementById('slotEditorBadgeDot');
    const text = document.getElementById('slotEditorBadgeText');
    if (!badge || !text) return;

    const validHex = (hex && hex.startsWith('#') && hex.length >= 4) ? hex : '#06B6D4';
    const style = (typeof getWristbandBadgeStyle === 'function')
        ? getWristbandBadgeStyle(validHex)
        : { backgroundColor: `${validHex}18`, borderColor: `${validHex}40`, color: validHex };

    badge.style.backgroundColor = style.backgroundColor;
    badge.style.borderColor = style.borderColor;
    badge.style.color = style.color;
    if (dot) {
        dot.style.background = validHex;
        dot.style.borderColor = style.dotBorderColor || 'transparent';
    }
    text.textContent = `${name || 'Band'} (${validHex})`;
}

window.openSlotEditorModal = (id) => {
    const modal = document.getElementById('slotEditorModal');
    const title = document.getElementById('slotEditorModalTitle');
    const form = document.getElementById('slotEditorForm');
    if (!modal) return;

    renderSlotEditorPaletteChips();

    if (id) {
        const slot = cachedAdminSlots.find(s => s.id === id);
        if (!slot) return;

        title.textContent = `Edit Time Slot (${slot.label})`;
        document.getElementById('editSlotId').value = slot.id;
        document.getElementById('slotEditorLabel').value = slot.label || '';
        document.getElementById('slotEditorStartHour').value = slot.start_hour ?? 11;
        document.getElementById('slotEditorEndHour').value = slot.end_hour ?? 12;
        document.getElementById('slotEditorSortOrder').value = slot.sort_order ?? 0;
        document.getElementById('slotEditorRemark').value = slot.remark || '';

        const hex = slot.resolved_hex || slot.color || '#06B6D4';
        const name = slot.resolved_color_name || slot.color_name || 'Cyan / Neon Blue';

        document.getElementById('slotEditorColorPicker').value = hex;
        document.getElementById('slotEditorColorHex').value = hex;
        document.getElementById('slotEditorColorName').value = name;
        document.getElementById('slotEditorActive').checked = slot.active === 1;

        updateSlotEditorLivePreview(hex, name);
    } else {
        title.textContent = 'Add New Time Slot';
        form.reset();
        document.getElementById('editSlotId').value = '';
        document.getElementById('slotEditorColorPicker').value = '#06B6D4';
        document.getElementById('slotEditorColorHex').value = '#06B6D4';
        document.getElementById('slotEditorColorName').value = 'Cyan / Neon Blue';
        document.getElementById('slotEditorActive').checked = true;
        document.getElementById('slotEditorStartHour').value = 11;
        document.getElementById('slotEditorEndHour').value = 12;
        document.getElementById('slotEditorSortOrder').value = (cachedAdminSlots.length + 1);

        updateSlotEditorLivePreview('#06B6D4', 'Cyan / Neon Blue');
    }

    modal.style.display = 'flex';
};

window.closeSlotEditorModal = () => {
    const modal = document.getElementById('slotEditorModal');
    if (modal) modal.style.display = 'none';
};

window.submitSlotEditorForm = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('slotEditorSubmitBtn');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Saving...';

    const id = document.getElementById('editSlotId').value;
    const label = document.getElementById('slotEditorLabel').value.trim();
    const start_hour = parseFloat(document.getElementById('slotEditorStartHour').value) || 0;
    const end_hour = parseFloat(document.getElementById('slotEditorEndHour').value) || 0;
    const sort_order = parseInt(document.getElementById('slotEditorSortOrder').value, 10) || 0;
    const remark = document.getElementById('slotEditorRemark').value.trim();
    const color = document.getElementById('slotEditorColorHex').value.trim().toUpperCase();
    const color_name = document.getElementById('slotEditorColorName').value.trim();
    const active = document.getElementById('slotEditorActive').checked ? 1 : 0;

    const payload = {
        label,
        start_hour,
        end_hour,
        sort_order,
        remark,
        color,
        color_name,
        active
    };

    try {
        const url = id ? `/api/admin/slots/${id}` : '/api/admin/slots';
        const method = id ? 'PUT' : 'POST';

        const res = await fetchAuth(url, {
            method,
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (!res.ok || (!data.success && !data.id)) {
            alert(data.error || 'Failed to save time slot');
            return;
        }

        alert(id ? `Time slot '${label}' updated successfully!` : `Time slot '${label}' created successfully!`);
        closeSlotEditorModal();
        loadAdminTimeSlots();
    } catch (err) {
        console.error('Error saving slot:', err);
        alert('Server error saving time slot.');
    } finally {
        btn.disabled = false;
        btn.textContent = origText;
    }
};

window.toggleSlotStatus = async (id, currentActive) => {
    try {
        const res = await fetchAuth(`/api/admin/slots/${id}/toggle`, { method: 'PATCH' });
        const data = await res.json();
        if (!res.ok || !data.success) {
            alert(data.error || 'Failed to toggle slot status');
            return;
        }
        loadAdminTimeSlots();
    } catch (e) {
        console.error(e);
        alert('Failed to toggle status.');
    }
};

window.deleteTimeSlotItem = async (id, label) => {
    if (!confirm(`Are you sure you want to delete the time slot '${label}'? Existing bookings will remain preserved.`)) return;

    try {
        const res = await fetchAuth(`/api/admin/slots/${id}`, { method: 'DELETE' });
        const data = await res.json();
        if (!res.ok || !data.success) {
            alert(data.error || 'Failed to delete time slot');
            return;
        }
        alert(`Time slot '${label}' deleted.`);
        loadAdminTimeSlots();
    } catch (e) {
        console.error(e);
        alert('Failed to delete time slot.');
    }
};

window.bulkDeleteSelectedSlots = async () => {
    const ids = Array.from(selectedSlotIds);
    if (ids.length === 0) {
        alert('Please select at least one time slot to delete.');
        return;
    }

    if (!confirm(`Are you sure you want to delete ${ids.length} selected time slot(s)?\nExisting customer bookings will remain preserved.`)) {
        return;
    }

    const btn = document.getElementById('btnBulkDeleteSlots');
    const origText = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span>⏳</span> Deleting...';
    }

    try {
        const res = await fetchAuth('/api/admin/slots/bulk-delete', {
            method: 'POST',
            body: JSON.stringify({ ids })
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
            alert(data.error || 'Failed to bulk delete time slots');
            return;
        }

        alert(data.message || `Successfully deleted ${ids.length} time slot(s).`);
        selectedSlotIds.clear();
        loadAdminTimeSlots();
    } catch (err) {
        console.error('Error bulk deleting slots:', err);
        alert('Server error while deleting selected slots.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = origText;
        }
    }
};

// Initial listener for nav-block-slots to auto load slots
document.getElementById('nav-block-slots')?.addEventListener('click', () => {
    switchSlotSubTab('manage');
});





// ==========================================
// UPGRADE & EDIT BOOKINGS / RESCHEDULING MODULE
// ==========================================

window._upgradeBookingState = null;
window._editBookingState = null;
window._adminAvailableProducts = [];
window._adminAvailableSlots = [];

// Load products for upgrade / edit selections
async function loadProductsForUpgrade() {
    if (window._adminAvailableProducts && window._adminAvailableProducts.length > 0) {
        return window._adminAvailableProducts;
    }
    try {
        const res = await fetch('/api/products');
        if (res.ok) {
            const data = await res.json();
            window._adminAvailableProducts = Array.isArray(data) ? data : [];
            return window._adminAvailableProducts;
        }
    } catch (e) {
        console.warn('Could not fetch products for upgrade:', e);
    }
    return [];
}

// Load time slots for edit / rescheduling
async function loadSlotsForEdit() {
    if (window._adminAvailableSlots && window._adminAvailableSlots.length > 0) {
        return window._adminAvailableSlots;
    }
    try {
        const res = await fetch('/api/slots');
        if (res.ok) {
            const data = await res.json();
            window._adminAvailableSlots = Array.isArray(data) ? data : [];
            return window._adminAvailableSlots;
        }
    } catch (e) {
        console.warn('Could not fetch slots for edit:', e);
    }
    return [];
}

// Open Upgrade Modal for a specific booking
window.openUpgradeBookingModal = async function(bookingId) {
    let booking = (window.allBookings || []).find(b => b.id === bookingId);
    if (!booking && window._deskVerifiedBookings) {
        booking = window._deskVerifiedBookings.find(b => b.id === bookingId);
    }
    if (!booking) {
        alert('Booking not found.');
        return;
    }

    window._upgradeBookingState = {
        booking: { ...booking },
        originalPrice: parseFloat(booking.price) || 0
    };

    const modal = document.getElementById('upgradeBookingModal');
    if (!modal) return;

    // Display current booking details
    document.getElementById('upgCurrentPackageName').textContent = booking.item_name || 'Simulator';
    document.getElementById('upgCurrentDateTime').textContent = `📅 ${booking.booking_date || '-'} | ⏰ ${booking.booking_time || '-'}`;
    document.getElementById('upgCurrentPriceDisplay').textContent = `₹${parseFloat(booking.price || 0).toFixed(2)}`;

    // Populate products dropdown
    const prods = await loadProductsForUpgrade();
    const select = document.getElementById('upgTargetProductSelect');
    select.innerHTML = '';

    if (prods.length === 0) {
        select.innerHTML = `
            <option value="RC Flying Sim" data-price="354">RC Flying Sim (₹354)</option>
            <option value="Flight Sim Pro (Boeing Edition)" data-price="1500">Flight Sim Pro (Boeing Edition) (₹1500)</option>
            <option value="Flight Sim Pro (Airbus Edition)" data-price="1770">Flight Sim Pro (Airbus Edition) (₹1770)</option>
            <option value="F1 Simulator Pro" data-price="1500">F1 Simulator Pro (₹1500)</option>
        `;
    } else {
        prods.forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.name;
            opt.dataset.price = p.price;
            opt.dataset.twoPlayerPrice = p.two_player_price || (p.price * 1.5);
            opt.textContent = `${p.name} — ₹${p.price}${p.two_player_price ? ` (2P: ₹${p.two_player_price})` : ''}`;
            if (p.name === booking.item_name) {
                opt.selected = true;
            }
            select.appendChild(opt);
        });
    }

    // Set player count
    const playersSelect = document.getElementById('upgPlayersSelect');
    playersSelect.value = String(booking.players || 1);
    const p2Box = document.getElementById('upgP2FieldBox');
    const p2Input = document.getElementById('upgP2NameInput');
    if (String(booking.players) === '2') {
        p2Box.style.display = 'block';
        p2Input.value = booking.player_two_name || '';
    } else {
        p2Box.style.display = 'none';
        p2Input.value = '';
    }

    // Reset complimentary checkbox
    const compCheck = document.getElementById('upgComplimentaryCheck');
    if (compCheck) compCheck.checked = false;

    // Recalculate price diff
    recalculateUpgradeDiff();

    modal.style.display = 'flex';
};

// Recalculate upgrade price difference
window.recalculateUpgradeDiff = function(manualPriceEdit = false) {
    if (!window._upgradeBookingState) return;

    const select = document.getElementById('upgTargetProductSelect');
    const playersSelect = document.getElementById('upgPlayersSelect');
    const p2Box = document.getElementById('upgP2FieldBox');
    const priceInput = document.getElementById('upgTargetPriceInput');
    const diffDisplay = document.getElementById('upgPriceDiffDisplay');
    const isComplimentary = document.getElementById('upgComplimentaryCheck')?.checked || false;

    const is2P = playersSelect.value === '2';
    if (p2Box) p2Box.style.display = is2P ? 'block' : 'none';

    const originalPrice = window._upgradeBookingState.originalPrice;
    let targetTotal = parseFloat(priceInput.value) || 0;

    if (isComplimentary) {
        targetTotal = originalPrice;
        priceInput.value = targetTotal.toFixed(2);
    } else if (!manualPriceEdit) {
        const selectedOpt = select.options[select.selectedIndex];
        if (selectedOpt) {
            const soloPrice = parseFloat(selectedOpt.dataset.price) || 0;
            const duoPrice = parseFloat(selectedOpt.dataset.twoPlayerPrice) || (soloPrice * 1.5);
            targetTotal = is2P ? duoPrice : soloPrice;
            priceInput.value = targetTotal.toFixed(2);
        }
    }

    const diff = targetTotal - originalPrice;

    window._upgradeBookingState.targetPrice = targetTotal;
    window._upgradeBookingState.priceDifference = diff;

    if (isComplimentary) {
        diffDisplay.textContent = `₹0.00 (Complimentary)`;
        diffDisplay.style.color = '#10B981';
    } else if (diff > 0) {
        diffDisplay.textContent = `+₹${diff.toFixed(2)}`;
        diffDisplay.style.color = 'var(--gold)';
    } else if (diff === 0) {
        diffDisplay.textContent = `₹0.00 (No change)`;
        diffDisplay.style.color = '#10B981';
    } else {
        diffDisplay.textContent = `-₹${Math.abs(diff).toFixed(2)}`;
        diffDisplay.style.color = '#f87171';
    }
};

window.closeUpgradeModal = function() {
    const modal = document.getElementById('upgradeBookingModal');
    if (modal) modal.style.display = 'none';
    window._upgradeBookingState = null;
};

// Submit Upgrade Booking - directly updates the order details (payment collected at desk/checkout)
window.submitUpgradeBooking = async function() {
    if (!window._upgradeBookingState) return;

    const { booking, targetPrice } = window._upgradeBookingState;
    const targetProduct = document.getElementById('upgTargetProductSelect').value;
    const players = parseInt(document.getElementById('upgPlayersSelect').value, 10) || 1;
    const p2Name = document.getElementById('upgP2NameInput')?.value || '';
    const btn = document.getElementById('btnSubmitUpgrade');

    const origBtnHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>⏳</span> Updating...';

    try {
        const updateRes = await fetchAuth(`/api/admin/bookings/${booking.id}/update-details`, {
            method: 'PUT',
            body: JSON.stringify({
                item_name: targetProduct,
                price: targetPrice,
                players: players,
                player_two_name: players === 2 ? p2Name : null
            })
        });

        const updateData = await updateRes.json();
        if (!updateRes.ok || !updateData.success) {
            throw new Error(updateData.error || 'Failed to update booking package');
        }

        const extraDue = parseFloat(updateData.updated?.amount_due) || 0;
        if (extraDue > 0) {
            alert(`✓ Order package updated to "${targetProduct}" (₹${targetPrice.toFixed(2)})!\n\nExtra Amount Due: ₹${extraDue.toFixed(2)}\nYou can send the payment link from Order Details.`);
        } else {
            alert(`✓ Order package updated to "${targetProduct}" (₹${targetPrice.toFixed(2)})!`);
        }
        closeUpgradeModal();

        // Refresh views
        if (typeof loadBookings === 'function') await loadBookings();
        if (typeof openOrderDetails === 'function') openOrderDetails(booking.order_id);
        if (window._deskVerifiedBookings && typeof renderDeskVerifiedBookings === 'function') {
            const deskItem = window._deskVerifiedBookings.find(b => b.id === booking.id);
            if (deskItem) {
                deskItem.item_name = targetProduct;
                deskItem.price = targetPrice;
                deskItem.amount_due = extraDue;
                deskItem.players = players;
                deskItem.player_two_name = players === 2 ? p2Name : null;
            }
            renderDeskVerifiedBookings();
        }

    } catch (err) {
        console.error('Upgrade submission error:', err);
        alert(err.message || 'Error updating booking package');
    } finally {
        btn.disabled = false;
        btn.innerHTML = origBtnHtml;
    }
};

window.openEditBookingModal = async function(bookingId) {
    let booking = (window.allBookings || []).find(b => b.id === bookingId);
    if (!booking && window._deskVerifiedBookings) {
        booking = window._deskVerifiedBookings.find(b => b.id === bookingId);
    }
    if (!booking) {
        alert('Booking not found.');
        return;
    }

    const existingPrice = parseFloat(booking.price) || 0;
    const existingDue = parseFloat(booking.amount_due) || 0;
    const isPaidItem = ['PAID', 'ATTENDED', 'SUCCESS', 'CASH'].includes((booking.status || '').toUpperCase()) || String(booking.order_id || '').startsWith('PAID_');
    const alreadyPaid = isPaidItem ? Math.max(0, existingPrice - existingDue) : 0;

    window._editBookingState = {
        ...booking,
        alreadyPaid,
        isPaidItem
    };

    const modal = document.getElementById('editBookingModal');
    if (!modal) return;

    // Load products
    const prods = await loadProductsForUpgrade();
    const itemSelect = document.getElementById('editItemSelect');
    itemSelect.innerHTML = '';
    if (prods.length === 0) {
        itemSelect.innerHTML = `
            <option value="RC Flying Sim" data-price="354" data-two-player-price="531">RC Flying Sim</option>
            <option value="Flight Sim Pro (Airbus Edition)" data-price="1770" data-two-player-price="2655">Flight Sim Pro (Airbus Edition)</option>
            <option value="F1 Simulator Pro" data-price="708" data-two-player-price="1062">F1 Simulator Pro</option>
        `;
    } else {
        prods.forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.name;
            opt.dataset.price = p.price;
            opt.dataset.twoPlayerPrice = p.two_player_price || (p.price * 1.5);
            opt.textContent = `${p.name} — ₹${p.price}${p.two_player_price ? ` (2P: ₹${p.two_player_price})` : ''}`;
            if (p.name === booking.item_name) opt.selected = true;
            itemSelect.appendChild(opt);
        });
    }

    // Load slots
    const slots = await loadSlotsForEdit();
    const timeSelect = document.getElementById('editBookingTimeSelect');
    timeSelect.innerHTML = '';
    if (slots.length === 0) {
        const defaultSlots = [
            '11:00 AM - 11:30 AM', '11:30 AM - 12:00 PM', '12:00 PM - 12:30 PM', '12:30 PM - 01:00 PM',
            '01:00 PM - 01:30 PM', '01:30 PM - 02:00 PM', '02:00 PM - 02:30 PM', '02:30 PM - 03:00 PM',
            '03:00 PM - 03:30 PM', '03:30 PM - 04:00 PM', '04:00 PM - 04:30 PM', '04:30 PM - 05:00 PM',
            '05:00 PM - 05:30 PM', '05:30 PM - 06:00 PM', '06:00 PM - 06:30 PM', '06:30 PM - 07:00 PM',
            '07:00 PM - 07:30 PM', '07:30 PM - 08:00 PM', '08:00 PM - 08:30 PM', '08:30 PM - 09:00 PM',
            '09:00 PM - 09:30 PM', '09:30 PM - 10:00 PM'
        ];
        defaultSlots.forEach(s => {
            const opt = document.createElement('option');
            opt.value = s;
            opt.textContent = s;
            if (s === booking.booking_time) opt.selected = true;
            timeSelect.appendChild(opt);
        });
    } else {
        slots.forEach(s => {
            const opt = document.createElement('option');
            opt.value = s.time_range || s.label;
            opt.textContent = s.time_range || s.label;
            if (opt.value === booking.booking_time) opt.selected = true;
            timeSelect.appendChild(opt);
        });
    }

    // Set Date input
    document.getElementById('editBookingDateInput').value = booking.booking_date || '';

    // Set Players & P2
    const playersSelect = document.getElementById('editPlayersSelect');
    playersSelect.value = String(booking.players || 1);
    const p2Box = document.getElementById('editP2Box');
    const p2Input = document.getElementById('editPlayerTwoNameInput');
    if (String(booking.players) === '2') {
        p2Box.style.display = 'block';
        p2Input.value = booking.player_two_name || '';
    } else {
        p2Box.style.display = 'none';
        p2Input.value = '';
    }

    // Price & Status
    document.getElementById('editPriceInput').value = parseFloat(booking.price || 0).toFixed(2);
    document.getElementById('editStatusSelect').value = (booking.status || 'PAID').toUpperCase();
    // Infer coupon discount multiplier from original booking price vs catalog price
    if (window._editBookingState.applied_coupon) {
        const initOpt = itemSelect.options[itemSelect.selectedIndex];
        if (initOpt && initOpt.dataset.price) {
            const is2PInit = String(booking.players) === '2';
            const origBase = is2PInit ? (parseFloat(initOpt.dataset.twoPlayerPrice) || parseFloat(initOpt.dataset.price) * 1.5) : parseFloat(initOpt.dataset.price);
            const origWithGst = origBase * 1.18;
            const curPrice = parseFloat(booking.price || 0);
            if (origWithGst > 0 && curPrice > 0 && curPrice < origWithGst) {
                window._editBookingState.discountMultiplier = curPrice / origWithGst;
            }
        }
    }
    recalculateEditPrice(true);

    modal.style.display = 'flex';
};

window.recalculateEditPrice = function(manualPriceEdit = false) {
    if (!window._editBookingState) return;
    const itemSelect = document.getElementById('editItemSelect');
    const playersSelect = document.getElementById('editPlayersSelect');
    const priceInput = document.getElementById('editPriceInput');
    const previewBox = document.getElementById('editExtraDuePreview');
    const breakdownEl = document.getElementById('editExtraDueBreakdown');
    const amountEl = document.getElementById('editExtraDueAmount');

    if (!manualPriceEdit && itemSelect && priceInput) {
        if (String(window._editBookingState.order_id || '').includes('_FZ_')) {
            priceInput.value = '0.00';
        } else {
            const selectedOpt = itemSelect.options[itemSelect.selectedIndex];
        if (selectedOpt && selectedOpt.dataset.price) {
            const is2P = playersSelect && playersSelect.value === '2';
            const soloPrice = parseFloat(selectedOpt.dataset.price) || 0;
            const duoPrice = parseFloat(selectedOpt.dataset.twoPlayerPrice) || (soloPrice * 1.5);
            let targetPrice = is2P ? duoPrice : soloPrice;
            const coupon = (window._editBookingState.applied_coupon || '').trim().toUpperCase();
            if (coupon) {
                if (coupon.includes('50')) {
                    targetPrice = targetPrice * 0.5;
                } else if (window._editBookingState.discountMultiplier && window._editBookingState.discountMultiplier < 1) {
                    targetPrice = targetPrice * window._editBookingState.discountMultiplier;
                }
            }
            // Add 18% GST on top of base price
            targetPrice = targetPrice * 1.18;
            if (targetPrice > 0) {
                priceInput.value = targetPrice.toFixed(2);
            }
        }
        }
    }

    const newPrice = parseFloat(priceInput?.value) || 0;
    const { alreadyPaid, isPaidItem } = window._editBookingState;
    const extraDue = isPaidItem ? Math.max(0, newPrice - alreadyPaid) : 0;

    if (previewBox) {
        if (extraDue > 0.01) {
            previewBox.style.display = 'flex';
            if (breakdownEl) breakdownEl.textContent = `Already Paid: ₹${alreadyPaid.toFixed(2)} → New Price: ₹${newPrice.toFixed(2)}`;
            if (amountEl) amountEl.textContent = `+₹${extraDue.toFixed(2)}`;
        } else {
            previewBox.style.display = 'none';
        }
    }
};

window.toggleEditP2Field = function() {
    const is2P = document.getElementById('editPlayersSelect').value === '2';
    const p2Box = document.getElementById('editP2Box');
    if (p2Box) p2Box.style.display = is2P ? 'block' : 'none';
};

window.closeEditBookingModal = function() {
    const modal = document.getElementById('editBookingModal');
    if (modal) modal.style.display = 'none';
    window._editBookingState = null;
};

// Submit Edit / Reschedule
window.submitEditBookingDetails = async function() {
    if (!window._editBookingState) return;

    const booking = window._editBookingState;
    const itemName = document.getElementById('editItemSelect').value;
    const bookingDate = document.getElementById('editBookingDateInput').value.trim();
    const bookingTime = document.getElementById('editBookingTimeSelect').value;
    const players = parseInt(document.getElementById('editPlayersSelect').value, 10) || 1;
    const playerTwoName = document.getElementById('editPlayerTwoNameInput').value.trim();
    const price = parseFloat(document.getElementById('editPriceInput').value) || 0;
    const status = document.getElementById('editStatusSelect').value;
    const btn = document.getElementById('btnSubmitEditBooking');

    if (!bookingDate) {
        alert('Booking date cannot be empty.');
        return;
    }

    const origText = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>⏳</span> Saving...';

    try {
        const res = await fetchAuth(`/api/admin/bookings/${booking.id}/update-details`, {
            method: 'PUT',
            body: JSON.stringify({
                item_name: itemName,
                booking_date: bookingDate,
                booking_time: bookingTime,
                players: players,
                player_two_name: players === 2 ? playerTwoName : null,
                price: price,
                status: status
            })
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to update booking details');
        }

        const extraDue = parseFloat(data.updated?.amount_due) || 0;
        if (extraDue > 0) {
            alert(`✓ Booking & slot details updated!\n\nExtra Amount Due: ₹${extraDue.toFixed(2)}\nYou can send a payment link to the customer from Order Details.`);
        } else {
            alert('✓ Booking & slot details updated successfully!');
        }
        closeEditBookingModal();

        // Refresh views
        if (typeof loadBookings === 'function') await loadBookings();
        if (typeof openOrderDetails === 'function') openOrderDetails(booking.order_id);
        if (window._deskVerifiedBookings && typeof renderDeskVerifiedBookings === 'function') {
            const deskItem = window._deskVerifiedBookings.find(b => b.id === booking.id);
            if (deskItem) {
                deskItem.item_name = itemName;
                deskItem.booking_date = bookingDate;
                deskItem.booking_time = bookingTime;
                deskItem.players = players;
                deskItem.player_two_name = players === 2 ? playerTwoName : null;
                deskItem.price = price;
                deskItem.amount_due = extraDue;
                deskItem.status = status;
            }
            renderDeskVerifiedBookings();
        }

    } catch (err) {
        console.error('Error saving booking changes:', err);
        alert(err.message || 'Failed to save changes.');
    } finally {
        btn.disabled = false;
        btn.innerHTML = origText;
    }
};



// Send Payment Link for Balance / Amount Due on an Order
window.sendOrderDuePaymentLink = async function(baseOrderId, amountDue) {
    if (!baseOrderId || !amountDue || parseFloat(amountDue) <= 0) return;

    const allRows = window.allBookings || [];
    const items = allRows.filter(b => {
        let bId = b.order_id || '';
        const parts = bId.split('_');
        if ((parts[1] === 'SP' || parts[1] === 'FZ') && parts.length >= 4) {
            bId = parts.slice(0, 3).join('_');
        } else if (parts.length >= 4 && !bId.startsWith('PAYDUE_FZ_') && !bId.startsWith('PAID_FZ_')) {
            bId = parts.slice(0, 3).join('_');
        }
        return bId === baseOrderId;
    });

    const order = items[0] || {};
    const cleanOrderId = String(baseOrderId).replace(/^#+/, '');
    const customerName = order.name || 'Customer';
    const customerPhone = order.phone || '';
    const customerEmail = order.email || '';
    const numAmount = parseFloat(amountDue);

    if (!confirm(`Generate & send payment link of ₹${numAmount.toFixed(2)} to ${customerName}${customerPhone ? ` (${customerPhone})` : ''} for Order #${cleanOrderId}?`)) {
        return;
    }

    const btn = document.getElementById('btnSendDuePaymentLink');
    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span>⏳</span> Creating & Sending Link...';
    }

    try {
        const orderIdsList = items.map(i => i.order_id).filter(Boolean);
        const res = await fetchAuth('/api/admin/payment-links', {
            method: 'POST',
            body: JSON.stringify({
                amount: numAmount,
                customer_name: customerName,
                customer_phone: customerPhone,
                customer_email: customerEmail,
                description: `Balance due after reschedule/upgrade for Order #${cleanOrderId}`,
                order_ids: orderIdsList.length > 0 ? orderIdsList : [baseOrderId]
            })
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to create payment link');
        }

        if (navigator.clipboard && data.pay_url) {
            navigator.clipboard.writeText(data.pay_url).catch(() => {});
        }

        if (data.wa_sent) {
            alert(`✓ Payment link of ₹${numAmount.toFixed(2)} created & sent to ${customerPhone} via WhatsApp!\n\nLink (copied to clipboard):\n${data.pay_url}`);
        } else if (data.wa_me_url) {
            if (confirm(`✓ Payment link created (copied to clipboard):\n${data.pay_url}\n\nWhatsApp auto-send was not triggered. Would you like to open WhatsApp Web to send it now?`)) {
                window.open(data.wa_me_url, '_blank');
            }
        } else {
            alert(`✓ Payment link created (copied to clipboard):\n${data.pay_url}`);
        }
    } catch (err) {
        console.error('Error sending order due payment link:', err);
        alert(err.message || 'Failed to create/send payment link.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = origHtml;
        }
    }
};

// Manual Send Advance Reminder & Payment Link
window.sendAdvanceReminderOrder = async function(orderId) {
    if (!orderId) return;
    document.querySelectorAll('.custom-dropdown-menu.open').forEach(m => m.classList.remove('open'));

    if (!confirm(`Send advance booking reminder with pre-arrival payment link to customer for Order #${orderId} via WhatsApp?`)) {
        return;
    }

    try {
        const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/send-advance-reminder`, {
            method: 'POST'
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
            alert(data.error || data.reason || 'Failed to dispatch advance notification.');
            return;
        }

        if (data.wa_sent) {
            alert(`✓ Advance reminder and payment link successfully sent to ${data.customer_phone} via WhatsApp!`);
        } else {
            // Prompt fallback link if Interakt wasn't live
            if (confirm(`Advance reminder prepared! WhatsApp direct sending status: ${data.interakt_error || 'Manual WhatsApp dispatch'}.\n\nWould you like to open WhatsApp Web / App to send now?`)) {
                window.open(data.wa_me_url, '_blank');
            }
        }
    } catch (e) {
        console.error('Error sending advance reminder:', e);
        alert(e.message || 'Server error sending advance reminder.');
    }
};


// ==========================================
// ADMIN NOTIFICATION PHONE NUMBERS CONTROLLER
// ==========================================
window._adminNotificationPhones = [];

async function loadAdminNotificationPhones() {
    try {
        const res = await fetchAuth('/api/admin/settings/admin-phones');
        if (res.ok) {
            const data = await res.json();
            window._adminNotificationPhones = Array.isArray(data.phones) ? data.phones : [];
            renderAdminNotificationPhones();
        }
    } catch (err) {
        console.error('Failed to load admin notification phones:', err);
    }
}

function renderAdminNotificationPhones() {
    const container = document.getElementById('adminPhonesListContainer');
    if (!container) return;

    if (!window._adminNotificationPhones || window._adminNotificationPhones.length === 0) {
        container.innerHTML = '<div style="color: var(--muted); font-size: 0.85rem; padding: 0.5rem 0;" id="adminPhonesEmptyMsg">No admin numbers configured. Add numbers above to receive booking alerts.</div>';
        return;
    }

    container.innerHTML = window._adminNotificationPhones.map((phone, idx) => `
        <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); padding: 0.65rem 0.9rem; border-radius: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
                <span style="color: #25D366; font-size: 1.1rem;">💬</span>
                <span style="color: #fff; font-family: monospace; font-size: 0.95rem; font-weight: 600;">${phone}</span>
            </div>
            <button type="button" onclick="removeAdminNotificationPhone(${idx})" style="background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.3); padding: 0.3rem 0.65rem; border-radius: 6px; cursor: pointer; font-size: 0.8rem; font-weight: 600; display: flex; align-items: center; gap: 4px;">
                <span>✕</span> Remove
            </button>
        </div>
    `).join('');
}

window.addAdminNotificationPhone = function() {
    const input = document.getElementById('adminPhoneInput');
    if (!input) return;
    let val = input.value.trim();
    if (!val) {
        alert('Please enter a phone number.');
        return;
    }

    // Clean phone number
    let clean = val.replace(/[^\d+]/g, '');
    if (!clean.startsWith('+')) {
        clean = '+91' + clean.replace(/^0+/, '');
    }

    if (clean.length < 12) {
        alert('Please enter a valid phone number (e.g. 9876543210).');
        return;
    }

    if (!window._adminNotificationPhones) window._adminNotificationPhones = [];
    if (window._adminNotificationPhones.includes(clean)) {
        alert('This phone number is already added.');
        return;
    }

    window._adminNotificationPhones.push(clean);
    input.value = '';
    renderAdminNotificationPhones();
};

window.removeAdminNotificationPhone = function(idx) {
    if (!window._adminNotificationPhones) return;
    window._adminNotificationPhones.splice(idx, 1);
    renderAdminNotificationPhones();
};

window.saveAdminNotificationPhones = async function() {
    const btn = document.getElementById('saveAdminPhonesBtn');
    const origText = btn ? btn.textContent : 'Save Notification Numbers';
    if (btn) {
        btn.textContent = 'Saving...';
        btn.disabled = true;
    }

    try {
        const res = await fetchAuth('/api/admin/settings/admin-phones', {
            method: 'POST',
            body: JSON.stringify({ phones: window._adminNotificationPhones || [] })
        });
        const data = await res.json();
        if (res.ok && data.success) {
            window._adminNotificationPhones = data.phones;
            renderAdminNotificationPhones();
            alert('Admin notification phone numbers saved successfully!');
        } else {
            alert(data.error || 'Failed to save admin notification numbers.');
        }
    } catch (err) {
        console.error(err);
        alert('Server error saving admin notification phone numbers.');
    } finally {
        if (btn) {
            btn.textContent = origText;
            btn.disabled = false;
        }
    }
};

// ==========================================
// CASH / DESK ASSISTED BOOKING CONTROLLER
// ==========================================

window._lastGeneratedCashBookingUrl = null;

window.openCashBookingModal = function() {
    const modal = document.getElementById('cashBookingModal');
    if (!modal) return;
    
    // Reset fields
    const phoneInput = document.getElementById('cbPhone');
    const nameInput = document.getElementById('cbName');
    const countryCodeSelect = document.getElementById('cbCountryCode');
    
    if (phoneInput) phoneInput.value = '';
    if (nameInput) nameInput.value = '';
    if (countryCodeSelect) countryCodeSelect.value = '+91';
    
    const feedbackBox = document.getElementById('cbFeedbackBox');
    if (feedbackBox) feedbackBox.style.display = 'none';
    
    modal.style.display = 'flex';
    document.getElementById('cbPhone')?.focus();
};

window.closeCashBookingModal = function() {
    const modal = document.getElementById('cashBookingModal');
    if (modal) modal.style.display = 'none';
};

window.submitCashBooking = async function(e) {
    e.preventDefault();
    const phoneInput = document.getElementById('cbPhone');
    const nameInput = document.getElementById('cbName');
    const countryCodeSelect = document.getElementById('cbCountryCode');
    const submitBtn = document.getElementById('cbSubmitBtn');

    const countryCode = countryCodeSelect ? countryCodeSelect.value.trim() : '+91';
    let rawPhone = phoneInput ? phoneInput.value.trim() : '';
    const name = nameInput ? nameInput.value.trim() : '';

    // Strip leading zeroes and non-digits
    let cleanDigits = rawPhone.replace(/\D/g, '').replace(/^0+/, '');

    const rule = window.getAdminPhoneRule ? window.getAdminPhoneRule(countryCode) : null;
    if (rule) {
        if (cleanDigits.length < rule.min || cleanDigits.length > rule.max) {
            alert(`Please enter a valid phone number for ${countryCode} (${rule.desc}).`);
            if (phoneInput) phoneInput.focus();
            return;
        }
        if (rule.pattern && !rule.pattern.test(cleanDigits)) {
            alert(`Please enter a valid phone number for ${countryCode} (${rule.desc}).`);
            if (phoneInput) phoneInput.focus();
            return;
        }
    } else if (!cleanDigits || cleanDigits.length < 5) {
        alert('Please enter a valid mobile number.');
        return;
    }

    // Format full international phone with +
    let fullPhone;
    if (rawPhone.startsWith('+')) {
        fullPhone = '+' + cleanDigits;
    } else {
        const codeDigits = countryCode.replace(/\D/g, '');
        if (cleanDigits.startsWith(codeDigits) && cleanDigits.length > codeDigits.length + 5) {
            fullPhone = '+' + cleanDigits;
        } else {
            fullPhone = `${countryCode}${cleanDigits}`;
        }
    }

    const origBtnHtml = submitBtn ? submitBtn.innerHTML : 'Send Pay-at-Desk Pass';
    if (submitBtn) {
        submitBtn.innerHTML = 'Generating & Sending...';
        submitBtn.disabled = true;
    }

    try {
        const res = await fetchAuth('/api/admin/desk-booking/send-link', {
            method: 'POST',
            body: JSON.stringify({
                phone: fullPhone,
                name,
                staff_remark: (document.getElementById('cbRemark')?.value || '').trim(),
                items: []
            })
        });

        const data = await res.json();
        if (res.ok && data.success) {
            window._lastGeneratedCashBookingUrl = data.bookingUrl;
            
            const feedbackBox = document.getElementById('cbFeedbackBox');
            const linkText = document.getElementById('cbLinkText');
            const waFallbackBtn = document.getElementById('cbWaFallbackBtn');
            const feedbackTitle = document.getElementById('cbFeedbackTitle');

            if (feedbackBox && linkText) {
                linkText.textContent = data.bookingUrl;
                feedbackBox.style.display = 'block';

                if (data.waDispatched) {
                    feedbackTitle.innerHTML = '✓ Link Sent to Customer WhatsApp!';
                    feedbackTitle.style.color = '#86efac';
                } else {
                    feedbackTitle.innerHTML = '✓ Pay-at-Desk Pass Created! (WhatsApp API offline / manual link ready)';
                    feedbackTitle.style.color = 'var(--gold)';
                }

                if (waFallbackBtn && data.waMeUrl) {
                    waFallbackBtn.href = data.waMeUrl;
                    waFallbackBtn.style.display = 'inline-flex';
                }
            }
        } else {
            alert(data.error || 'Failed to generate cash booking link.');
        }
    } catch (err) {
        console.error(err);
        alert('Server error creating cash booking pass.');
    } finally {
        if (submitBtn) {
            submitBtn.innerHTML = origBtnHtml;
            submitBtn.disabled = false;
        }
    }
};

window.copyCashBookingLink = function() {
    if (!window._lastGeneratedCashBookingUrl) return;
    navigator.clipboard.writeText(window._lastGeneratedCashBookingUrl).then(() => {
        alert('Copied Pay-at-Desk link to clipboard!');
    }).catch(() => {
        prompt('Copy this link:', window._lastGeneratedCashBookingUrl);
    });
};

// ==========================================
// STANDARDIZED INTERNATIONAL PHONE VALIDATION
// ==========================================

const ADMIN_PHONE_RULES = {
    '+91':  { min: 10, max: 10, placeholder: '9876543210', pattern: /^[6-9]\d{9}$/, desc: '10 digits starting with 6-9' },
    '+1':   { min: 10, max: 10, placeholder: '2025550123', pattern: /^\d{10}$/, desc: '10 digits' },
    '+44':  { min: 10, max: 10, placeholder: '7911123456', pattern: /^\d{10}$/, desc: '10 digits' },
    '+971': { min: 9,  max: 9,  placeholder: '501234567',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+65':  { min: 8,  max: 8,  placeholder: '81234567',   pattern: /^\d{8}$/, desc: '8 digits' },
    '+61':  { min: 9,  max: 9,  placeholder: '412345678',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+966': { min: 9,  max: 9,  placeholder: '501234567',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+974': { min: 8,  max: 8,  placeholder: '33123456',   pattern: /^\d{8}$/, desc: '8 digits' },
    '+968': { min: 8,  max: 8,  placeholder: '91234567',   pattern: /^\d{8}$/, desc: '8 digits' },
    '+965': { min: 8,  max: 8,  placeholder: '91234567',   pattern: /^\d{8}$/, desc: '8 digits' },
    '+973': { min: 8,  max: 8,  placeholder: '39123456',   pattern: /^\d{8}$/, desc: '8 digits' },
    '+49':  { min: 10, max: 11, placeholder: '15123456789', pattern: /^\d{10,11}$/, desc: '10-11 digits' },
    '+33':  { min: 9,  max: 9,  placeholder: '612345678',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+39':  { min: 9,  max: 10, placeholder: '3201234567', pattern: /^\d{9,10}$/, desc: '9-10 digits' },
    '+34':  { min: 9,  max: 9,  placeholder: '612345678',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+31':  { min: 9,  max: 9,  placeholder: '612345678',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+41':  { min: 9,  max: 9,  placeholder: '781234567',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+46':  { min: 9,  max: 9,  placeholder: '701234567',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+47':  { min: 8,  max: 8,  placeholder: '41234567',   pattern: /^\d{8}$/, desc: '8 digits' },
    '+353': { min: 9,  max: 9,  placeholder: '851234567',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+64':  { min: 8,  max: 10, placeholder: '211234567',  pattern: /^\d{8,10}$/, desc: '8-10 digits' },
    '+60':  { min: 9,  max: 10, placeholder: '123456789',  pattern: /^\d{9,10}$/, desc: '9-10 digits' },
    '+62':  { min: 9,  max: 12, placeholder: '8123456789', pattern: /^\d{9,12}$/, desc: '9-12 digits' },
    '+66':  { min: 9,  max: 9,  placeholder: '812345678',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+63':  { min: 10, max: 10, placeholder: '9123456789', pattern: /^\d{10}$/, desc: '10 digits' },
    '+84':  { min: 9,  max: 10, placeholder: '912345678',  pattern: /^\d{9,10}$/, desc: '9-10 digits' },
    '+81':  { min: 10, max: 10, placeholder: '9012345678', pattern: /^\d{10}$/, desc: '10 digits' },
    '+82':  { min: 9,  max: 10, placeholder: '1012345678', pattern: /^\d{9,10}$/, desc: '9-10 digits' },
    '+86':  { min: 11, max: 11, placeholder: '13800138000', pattern: /^\d{11}$/, desc: '11 digits' },
    '+852': { min: 8,  max: 8,  placeholder: '91234567',   pattern: /^\d{8}$/, desc: '8 digits' },
    '+27':  { min: 9,  max: 9,  placeholder: '821234567',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+55':  { min: 10, max: 11, placeholder: '11987654321', pattern: /^\d{10,11}$/, desc: '10-11 digits' },
    '+52':  { min: 10, max: 10, placeholder: '5512345678', pattern: /^\d{10}$/, desc: '10 digits' },
    '+94':  { min: 9,  max: 9,  placeholder: '771234567',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+880': { min: 10, max: 10, placeholder: '1712345678', pattern: /^\d{10}$/, desc: '10 digits' },
    '+977': { min: 10, max: 10, placeholder: '9841234567', pattern: /^\d{10}$/, desc: '10 digits' },
    '+92':  { min: 10, max: 10, placeholder: '3001234567', pattern: /^\d{10}$/, desc: '10 digits' },
    '+20':  { min: 10, max: 10, placeholder: '1012345678', pattern: /^\d{10}$/, desc: '10 digits' },
    '+90':  { min: 10, max: 10, placeholder: '5321234567', pattern: /^\d{10}$/, desc: '10 digits' },
    '+7':   { min: 10, max: 10, placeholder: '9123456789', pattern: /^\d{10}$/, desc: '10 digits' }
};

window.getAdminPhoneRule = function(countryCode) {
    const dial = (countryCode || '+91').trim();
    return ADMIN_PHONE_RULES[dial] || { min: 7, max: 15, placeholder: 'Phone Number', pattern: /^\d{7,15}$/, desc: '7 to 15 digits' };
};

window.setupAdminPhoneValidation = function(phoneInputId, countryCodeSelectId) {
    const phoneInput = document.getElementById(phoneInputId);
    const codeSelect = document.getElementById(countryCodeSelectId);
    if (!phoneInput) return;

    function applyPhoneConfig() {
        const dial = codeSelect ? codeSelect.value : '+91';
        const rule = window.getAdminPhoneRule(dial);
        phoneInput.maxLength = rule.max;
        if (rule.placeholder) {
            phoneInput.placeholder = (dial === '+91') ? '10-digit mobile number' : `e.g. ${rule.placeholder}`;
        }
        let digits = phoneInput.value.replace(/\D/g, '');
        if (digits.length > rule.max) {
            digits = digits.slice(0, rule.max);
        }
        phoneInput.value = digits;
    }

    phoneInput.addEventListener('input', function() {
        const dial = codeSelect ? codeSelect.value : '+91';
        const rule = window.getAdminPhoneRule(dial);
        let digits = this.value.replace(/\D/g, '');
        if (digits.length > rule.max) {
            digits = digits.slice(0, rule.max);
        }
        this.value = digits;
    });

    phoneInput.addEventListener('keydown', function(e) {
        const dial = codeSelect ? codeSelect.value : '+91';
        const rule = window.getAdminPhoneRule(dial);
        const allowedKeys = ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Home', 'End'];
        if (allowedKeys.includes(e.key) || e.ctrlKey || e.metaKey) return;
        if (!/^\d$/.test(e.key)) {
            e.preventDefault();
            return;
        }
        const selStart = this.selectionStart;
        const selEnd = this.selectionEnd;
        if (this.value.length >= rule.max && selStart === selEnd) {
            e.preventDefault();
        }
    });

    if (codeSelect) {
        codeSelect.addEventListener('change', applyPhoneConfig);
    }
    applyPhoneConfig();
};

// Initialize phone validation pairs across admin dashboard
document.addEventListener('DOMContentLoaded', () => {
    window.setupAdminPhoneValidation('cbPhone', 'cbCountryCode');
    window.setupAdminPhoneValidation('deskCustomerPhone', 'deskCustomerCountryCode');
    window.setupAdminPhoneValidation('plPhone', 'plCountryCode');
    window.setupAdminPhoneValidation('plPagePhone', 'plPageCountryCode');
});

// =========================================================================
// PILOT BOOKING ADMIN MANAGEMENT
// =========================================================================

let _allPilotBookings = [];
let _pilotAdminCatalog = [];

// Initialize Pilot Bookings listener on tab click
document.querySelector('.nav-btn[data-target="tab-pilot-bookings"]')?.addEventListener('click', () => {
    loadPilotAdminData();
});

async function loadPilotAdminData() {
    await Promise.all([
        loadPilotAdminConfig(),
        loadPilotBookingsList()
    ]);
}

// 1. Load Admin Pilot Config & Products Catalog
async function loadPilotAdminConfig() {
    try {
        const res = await fetchAuth('/api/admin/pilot/config');
        if (!res.ok) return;
        const data = await res.json();
        if (!data.success) return;

        const config = data.config || {};
        _pilotAdminCatalog = data.catalog || [];

        // Set inputs
        const isActive = config.is_active !== false;
        const toggleEl = document.getElementById('pilotPromoActiveToggle');
        if (toggleEl) {
            toggleEl.checked = isActive;
            onPilotActiveToggleChange();
        }

        const maxMinsInput = document.getElementById('pilotMaxMinutesInput');
        if (maxMinsInput) maxMinsInput.value = config.max_minutes_per_sim || 180;

        const durationSelect = document.getElementById('pilotSlotDurationSelect');
        if (durationSelect) durationSelect.value = String(config.session_duration_minutes || 30);

        const couponInput = document.getElementById('pilotCouponCodeInput');
        if (couponInput) couponInput.value = config.coupon_code || 'PILOT100';

        // Render simulator checkboxes (exactly 2 must be chosen)
        renderPilotSimulatorCheckboxes(config.selected_simulators || []);

    } catch (err) {
        console.error('Error loading pilot admin config:', err);
    }
}

function renderPilotSimulatorCheckboxes(selectedNames) {
    const container = document.getElementById('pilotSimulatorCheckboxes');
    if (!container) return;

    if (!_pilotAdminCatalog || _pilotAdminCatalog.length === 0) {
        container.innerHTML = '<span style="color: var(--muted);">No products found in catalog.</span>';
        return;
    }

    container.innerHTML = _pilotAdminCatalog.map(prod => {
        const isChecked = selectedNames.includes(prod.name);
        return `
            <label class="pilot-sim-checkbox-card" style="display: flex; align-items: center; gap: 8px; padding: 0.65rem 0.85rem; background: rgba(255,255,255,0.04); border-radius: 8px; cursor: pointer; border: 1px solid var(--border); transition: all 0.2s ease;">
                <input type="checkbox" name="pilotSimulatorChoice" value="${escapeHtml(prod.name)}" ${isChecked ? 'checked' : ''} onchange="onPilotSimCheckboxChange()">
                <span style="font-size: 0.88rem; font-weight: 600; color: #fff;">${escapeHtml(prod.name)}</span>
            </label>
        `;
    }).join('');

    updatePilotSimCountLabel();
}

function onPilotSimCheckboxChange() {
    const checked = Array.from(document.querySelectorAll('input[name="pilotSimulatorChoice"]:checked'));
    if (checked.length > 2) {
        alert('You can select a maximum of exactly two simulators for Pilot Booking.');
        // Uncheck the last one
        event.target.checked = false;
    }
    updatePilotSimCountLabel();
}

function onPilotActiveToggleChange() {
    const toggleEl = document.getElementById('pilotPromoActiveToggle');
    const labelEl = document.getElementById('pilotActiveStatusLabel');
    if (toggleEl && labelEl) {
        if (toggleEl.checked) {
            labelEl.textContent = 'Offer Active';
            labelEl.style.color = 'var(--gold)';
        } else {
            labelEl.textContent = 'Offer Inactive';
            labelEl.style.color = '#ef4444';
        }
    }
}

function updatePilotSimCountLabel() {
    const checked = Array.from(document.querySelectorAll('input[name="pilotSimulatorChoice"]:checked'));
    const countEl = document.getElementById('pilotSimSelectionCount');
    if (countEl) {
        countEl.textContent = `Selected: ${checked.length} of 2 (Exactly two required)`;
        countEl.style.color = checked.length === 2 ? '#10B981' : '#F59E0B';
    }
}

// 2. Save Pilot Config
async function savePilotConfig(e) {
    e.preventDefault();
    const checked = Array.from(document.querySelectorAll('input[name="pilotSimulatorChoice"]:checked')).map(cb => cb.value);

    if (checked.length !== 2) {
        alert('Please select exactly two simulators from the catalog.');
        return;
    }

    const maxMins = parseInt(document.getElementById('pilotMaxMinutesInput')?.value, 10) || 180;
    const duration = parseInt(document.getElementById('pilotSlotDurationSelect')?.value, 10) || 30;
    const coupon = (document.getElementById('pilotCouponCodeInput')?.value || 'PILOT100').trim().toUpperCase();
    const isActive = document.getElementById('pilotPromoActiveToggle')?.checked ?? true;

    const saveBtn = document.getElementById('savePilotConfigBtn');
    if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerText = 'Saving...';
    }

    try {
        const res = await fetchAuth('/api/admin/pilot/config', {
            method: 'POST',
            body: JSON.stringify({
                is_active: isActive,
                selected_simulators: checked,
                max_minutes_per_sim: Math.min(maxMins, 180),
                session_duration_minutes: duration,
                coupon_code: coupon
            })
        });

        const data = await res.json();
        if (res.ok && data.success) {
            alert('Pilot Booking configuration updated successfully!');
        } else {
            alert(data.error || 'Failed to update pilot configuration');
        }
    } catch (err) {
        alert('Network error while saving pilot configuration');
    } finally {
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.innerHTML = '<span>💾</span> Save Configuration';
        }
    }
}

// 3. Load Pilot Bookings List
async function loadPilotBookingsList() {
    const tbody = document.getElementById('pilotBookingsTableBody');
    if (!tbody) return;

    try {
        const res = await fetchAuth('/api/admin/pilot/bookings');
        if (!res.ok) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 2rem; color: #f87171;">Failed to load pilot bookings.</td></tr>';
            return;
        }

        const data = await res.json();
        _allPilotBookings = data.pilot_bookings || [];
        renderPilotBookingsTable(_allPilotBookings);
        if (_adminPilotViewMode === 'slots') renderAdminPilotSlotView();

    } catch (err) {
        console.error('Error fetching pilot bookings:', err);
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 2rem; color: #f87171;">Network error loading pilot bookings.</td></tr>';
    }
}

function renderPilotBookingsTable(bookings) {
    const tbody = document.getElementById('pilotBookingsTableBody');
    if (!tbody) return;

    if (!bookings || bookings.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 2.5rem; color: var(--muted);">No pilot bookings found.</td></tr>';
        return;
    }

    tbody.innerHTML = bookings.map(b => {
        // Verification badge
        let badgeHtml = '';
        if (b.verification_status === 'USED') {
            badgeHtml = '<span style="background: rgba(16,185,129,0.15); color: #10B981; border: 1px solid rgba(16,185,129,0.3); padding: 3px 8px; border-radius: 6px; font-weight: 700; font-size: 0.78rem;">✓ Confirmed</span>';
        } else if (b.verification_status === 'HELD') {
            badgeHtml = '<span style="background: rgba(245,158,11,0.15); color: #F59E0B; border: 1px solid rgba(245,158,11,0.3); padding: 3px 8px; border-radius: 6px; font-weight: 700; font-size: 0.78rem;">⏳ Checkout Hold</span>';
        } else if (b.verification_status === 'SUSPICIOUS_CANCELLED') {
            badgeHtml = '<span style="background: rgba(239,68,68,0.15); color: #EF4444; border: 1px solid rgba(239,68,68,0.3); padding: 3px 8px; border-radius: 6px; font-weight: 700; font-size: 0.78rem;">🚫 Flagged & Cancelled</span>';
        } else {
            badgeHtml = `<span style="background: rgba(255,255,255,0.08); color: #fff; padding: 3px 8px; border-radius: 6px; font-size: 0.78rem;">${escapeHtml(b.verification_status)}</span>`;
        }

        // Slots summary
        let slotsHtml = '<span style="color: var(--muted); font-size: 0.8rem;">No slots active</span>';
        if (b.slots && b.slots.length > 0) {
            slotsHtml = b.slots.map(s => `
                <div style="font-size: 0.82rem; margin-bottom: 2px;">
                    <strong>${escapeHtml(s.item_name)}</strong> &bull; ${escapeHtml(s.date)} (${escapeHtml(s.time)})
                </div>
            `).join('');
        }

        // Document button
        let docBtnHtml = `<div style="display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap;">`;
        if (b.has_document) {
            docBtnHtml += `
                <button type="button" onclick="viewPilotAdmitCard(${b.admit_card_id})" class="btn" style="background: rgba(59,130,246,0.12); color: #3B82F6; border: 1px solid rgba(59,130,246,0.3); font-size: 0.8rem; font-weight: 700; padding: 0.4rem 0.8rem; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 5px;">
                    📄 View Card
                </button>
            `;
        } else {
            docBtnHtml += `<span style="color: var(--muted); font-size: 0.8rem;">No file</span>`;
        }
        docBtnHtml += `
            <button type="button" onclick="uploadPilotAdmitCard(${b.admit_card_id})" title="Upload or replace admit card file" class="btn" style="background: rgba(16,185,129,0.12); color: #10B981; border: 1px solid rgba(16,185,129,0.3); font-size: 0.78rem; font-weight: 700; padding: 0.4rem 0.7rem; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;">
                ⬆️ Upload
            </button>
        </div>`;

        // Actions: Cancel suspicious reservation & Delete Record
        let actionBtnHtml = '<div style="display: flex; gap: 6px; justify-content: flex-end; align-items: center;">';
        
        if (b.verification_status !== 'SUSPICIOUS_CANCELLED') {
            actionBtnHtml += `
                <button type="button" onclick="cancelSuspiciousPilotBooking(${b.admit_card_id}, '${escapeHtml(b.candidate_name || '')}')" class="btn" style="background: rgba(239,68,68,0.12); color: #EF4444; border: 1px solid rgba(239,68,68,0.3); font-size: 0.78rem; font-weight: 700; padding: 0.35rem 0.7rem; border-radius: 6px; cursor: pointer;">
                    Cancel
                </button>
            `;
        } else {
            actionBtnHtml += `<span style="font-size: 0.72rem; color: var(--muted); max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(b.cancellation_reason || 'Cancelled')}">${escapeHtml(b.cancellation_reason || 'Cancelled')}</span>`;
        }

        actionBtnHtml += `
            <button type="button" onclick="deletePilotRecord(${b.admit_card_id}, '${escapeHtml(b.candidate_name || '')}')" class="btn" title="Delete record and free slots" style="background: rgba(255,255,255,0.06); color: #94a3b8; border: 1px solid rgba(255,255,255,0.15); font-size: 0.78rem; font-weight: 700; padding: 0.35rem 0.6rem; border-radius: 6px; cursor: pointer;">
                🗑️
            </button>
        </div>`;

        return `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
                <td style="padding: 0.85rem;">
                    <div style="font-weight: 700; color: #fff;">${escapeHtml(b.candidate_name || 'Pilot')}</div>
                    <div style="font-size: 0.78rem; color: var(--muted);">${escapeHtml(b.candidate_phone || '')} &bull; ${escapeHtml(b.candidate_email || '')}</div>
                </td>
                <td style="padding: 0.85rem;">
                    <code style="background: rgba(229,184,105,0.1); color: var(--gold); padding: 2px 6px; border-radius: 4px; font-size: 0.82rem;">${escapeHtml(b.raw_identifier || 'N/A')}</code>
                </td>
                <td style="padding: 0.85rem;">${slotsHtml}</td>
                <td style="padding: 0.85rem;">${badgeHtml}</td>
                <td style="padding: 0.85rem;">${docBtnHtml}</td>
                <td style="padding: 0.85rem; text-align: right;">${actionBtnHtml}</td>
            </tr>
        `;
    }).join('');
}

function filterPilotBookingsTable() {
    const query = (document.getElementById('pilotBookingSearchInput')?.value || '').trim().toLowerCase();
    if (!query) {
        renderPilotBookingsTable(_allPilotBookings);
        return;
    }

    const filtered = _allPilotBookings.filter(b => {
        const name = (b.candidate_name || '').toLowerCase();
        const email = (b.candidate_email || '').toLowerCase();
        const phone = (b.candidate_phone || '').toLowerCase();
        const id = (b.raw_identifier || '').toLowerCase();
        return name.includes(query) || email.includes(query) || phone.includes(query) || id.includes(query);
    });

    renderPilotBookingsTable(filtered);
}

// 4. View Pilot Admit Card (Privately streams authenticated file)
window.uploadPilotAdmitCard = function(cardId) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*,application/pdf';
    input.onchange = async () => {
        const file = input.files && input.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('admit_card', file);

        try {
            const token = localStorage.getItem('admin_token') || '';
            const res = await fetch(`/api/admin/pilot/admit-card/${cardId}/upload`, {
                method: 'POST',
                headers: token ? { 'Authorization': `Bearer ${token}` } : {},
                body: formData
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Upload failed');
            }
            alert('✓ Admit card uploaded and saved to database!');
            if (typeof loadPilotBookings === 'function') loadPilotBookings();
        } catch (err) {
            console.error('Error uploading admit card:', err);
            alert(err.message || 'Failed to upload admit card.');
        }
    };
    input.click();
};

async function viewPilotAdmitCard(cardId) {
    const adminToken = localStorage.getItem('admin_token') || localStorage.getItem('havoc_admin_token') || sessionStorage.getItem('admin_token') || sessionStorage.getItem('havoc_admin_token');
    if (!adminToken) {
        alert('Authentication expired. Please log in again.');
        return;
    }

    try {
        const res = await fetch(`/api/admin/pilot/admit-card/${cardId}`, {
            headers: { 'Authorization': `Bearer ${adminToken}` }
        });

        if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            alert(errData.error || 'Failed to retrieve admit card document.');
            return;
        }

        const blob = await res.blob();
        const fileUrl = URL.createObjectURL(blob);
        window.open(fileUrl, '_blank');
    } catch (e) {
        alert('Error viewing admit card document.');
    }
}

// 5. Cancel Suspicious Pilot Reservation
async function cancelSuspiciousPilotBooking(cardId, pilotName) {
    const reason = prompt(`Reason for cancelling suspicious reservation for ${pilotName || 'this applicant'}?\n(Slots will be released; admit card will remain permanently locked from reuse):`, 'Invalid or forged admit card details');
    if (reason === null) return; // user cancelled prompt

    try {
        const res = await fetchAuth('/api/admin/pilot/cancel', {
            method: 'POST',
            body: JSON.stringify({
                admit_card_id: cardId,
                reason: reason.trim() || 'Suspicious admit card cancelled by staff'
            })
        });

        const data = await res.json();
        if (res.ok && data.success) {
            alert(data.message || 'Reservation cancelled and card locked.');
            await loadPilotBookingsList();
        } else {
            alert(data.error || 'Failed to cancel reservation');
        }
    } catch (e) {
        alert('Network error while cancelling reservation');
    }
}

// 6. Delete Pilot Admit Card Record & Free Locks
async function deletePilotRecord(cardId, pilotName) {
    if (!confirm(`Are you sure you want to permanently delete the pilot record for "${pilotName || 'this applicant'}"?\n\nThis will remove the record and clear any slot holds or admit card locks.`)) {
        return;
    }

    try {
        const res = await fetchAuth(`/api/admin/pilot/record/${cardId}`, {
            method: 'DELETE'
        });

        const data = await res.json();
        if (res.ok && data.success) {
            alert(data.message || 'Record deleted successfully.');
            await loadPilotBookingsList();
        } else {
            alert(data.error || 'Failed to delete record');
        }
    } catch (e) {
        alert('Network error while deleting record');
    }
}


// ==========================================
// ADMIN TOP HEADER PROFILE MODAL
// ==========================================
let _pendingProfilePhoto = null;

function applyAdminProfileToUI() {
    try {
        const saved = JSON.parse(localStorage.getItem('havocAdminProfile') || '{}');
        const name = saved.name || 'admin';
        const role = saved.role || 'Super Admin';
        const photo = saved.photo || null;
        const initial = (name[0] || 'A').toUpperCase();

        const nameEl = document.getElementById('headerProfileName');
        const roleEl = document.getElementById('headerProfileRole');
        const avatarEl = document.getElementById('headerProfileAvatar');
        if (nameEl) nameEl.textContent = name;
        if (roleEl) roleEl.textContent = role;
        if (avatarEl) {
            if (photo) {
                avatarEl.innerHTML = `<img src="${photo}" style="width:100%;height:100%;object-fit:cover;">`;
            } else {
                avatarEl.textContent = initial;
            }
        }
    } catch (e) {}
}

window.openEditProfileModal = function() {
    const saved = JSON.parse(localStorage.getItem('havocAdminProfile') || '{}');
    const name = saved.name || 'admin';
    const role = saved.role || 'Super Admin';
    _pendingProfilePhoto = saved.photo || null;

    const nameInput = document.getElementById('editProfileNameInput');
    const roleInput = document.getElementById('editProfileRoleInput');
    const preview = document.getElementById('editProfileAvatarPreview');
    if (nameInput) nameInput.value = name;
    if (roleInput) roleInput.value = role;
    if (preview) {
        if (_pendingProfilePhoto) {
            preview.innerHTML = `<img src="${_pendingProfilePhoto}" style="width:100%;height:100%;object-fit:cover;">`;
        } else {
            preview.textContent = (name[0] || 'A').toUpperCase();
        }
    }
    const modal = document.getElementById('editProfileModal');
    if (modal) modal.style.display = 'flex';
};

window.closeEditProfileModal = function() {
    const modal = document.getElementById('editProfileModal');
    if (modal) modal.style.display = 'none';
};

window.handleProfilePhotoChange = function(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        _pendingProfilePhoto = e.target.result;
        const preview = document.getElementById('editProfileAvatarPreview');
        if (preview) preview.innerHTML = `<img src="${_pendingProfilePhoto}" style="width:100%;height:100%;object-fit:cover;">`;
    };
    reader.readAsDataURL(file);
};

window.removeProfilePhoto = function() {
    _pendingProfilePhoto = null;
    const nameInput = document.getElementById('editProfileNameInput');
    const preview = document.getElementById('editProfileAvatarPreview');
    if (preview) preview.textContent = ((nameInput && nameInput.value ? nameInput.value[0] : 'A') || 'A').toUpperCase();
};

window.saveAdminProfile = function() {
    const name = (document.getElementById('editProfileNameInput')?.value || 'admin').trim() || 'admin';
    const role = (document.getElementById('editProfileRoleInput')?.value || 'Super Admin').trim() || 'Super Admin';
    localStorage.setItem('havocAdminProfile', JSON.stringify({ name, role, photo: _pendingProfilePhoto }));
    applyAdminProfileToUI();
    closeEditProfileModal();
};

document.addEventListener('DOMContentLoaded', applyAdminProfileToUI);

window.toggleInstructorMultiSim = async function(id, enabled) {
    try {
        const res = await fetchAuth(`/api/admin/instructors/${id}/multi-sim`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ allow_multi_sim: enabled ? 1 : 0 })
        });
        if (!res.ok) alert('Failed to update Multi-Sim setting');
    } catch (e) {
        alert('Network error updating Multi-Sim setting');
    }
};

async function loadAdvanceNotificationSettings() {
    try {
        const res = await fetchAuth('/api/admin/advance-notification-settings');
        if (!res.ok) return;
        const data = await res.json();
        const h = document.getElementById('advNotifHours');
        const b = document.getElementById('advNotifBrand');
        const t = document.getElementById('advNotifTemplate');
        if (h && data.hours) h.value = String(data.hours);
        if (b && data.brand) b.value = data.brand;
        if (t && data.template) t.value = data.template;
    } catch (e) {}
}

window.saveAdvanceNotificationSettings = async function() {
    const btn = document.getElementById('saveAdvNotifBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    try {
        const res = await fetchAuth('/api/admin/advance-notification-settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                hours: document.getElementById('advNotifHours')?.value || 24,
                brand: document.getElementById('advNotifBrand')?.value || 'Havoc Sim Podium',
                template: document.getElementById('advNotifTemplate')?.value || 'havoc_advance_booking_reminder'
            })
        });
        if (res.ok) alert('Advance notification settings saved!');
        else alert('Failed to save notification settings.');
    } catch (e) {
        alert('Network error saving notification settings.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = orig; }
    }
};

window.sendTestAdvanceNotification = async function() {
    const phone = document.getElementById('advNotifTestPhone')?.value.trim();
    if (!phone) return alert('Please enter a phone number to send the test reminder.');
    const btn = document.getElementById('advNotifTestBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
    try {
        const res = await fetchAuth('/api/admin/advance-notification-test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                phone,
                brand: document.getElementById('advNotifBrand')?.value || 'Havoc Sim Podium',
                template: document.getElementById('advNotifTemplate')?.value || 'havoc_advance_booking_reminder'
            })
        });
        const data = await res.json();
        if (res.ok) alert(data.message || 'Test reminder sent!');
        else alert(data.error || 'Failed to send test reminder.');
    } catch (e) {
        alert('Network error sending test reminder.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = orig; }
    }
};

document.addEventListener('DOMContentLoaded', loadAdvanceNotificationSettings);

async function loadAdminAlertSettings() {
    try {
        const res = await fetchAuth('/api/admin/admin-alert-settings');
        if (!res.ok) return;
        const data = await res.json();
        const prior = document.getElementById('adminAlertPriorEnabled');
        const instant = document.getElementById('adminAlertInstantEnabled');
        const cons = document.getElementById('adminAlertConsolidated');
        const lead = document.getElementById('adminAlertLeadMinutes');
        const brand = document.getElementById('adminAlertBrand');
        const tpl = document.getElementById('adminAlertTemplate');
        if (prior) prior.checked = !!data.priorEnabled;
        if (instant) instant.checked = !!data.instantEnabled;
        if (cons) cons.checked = !!data.consolidated;
        if (lead && data.leadMinutes) lead.value = String(data.leadMinutes);
        if (brand && data.brand) brand.value = data.brand;
        if (tpl && data.template) tpl.value = data.template;
    } catch (e) {}
}

window.saveAdminAlertSettings = async function() {
    const btn = document.getElementById('saveAdminAlertSettingsBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    try {
        const res = await fetchAuth('/api/admin/admin-alert-settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                priorEnabled: !!document.getElementById('adminAlertPriorEnabled')?.checked,
                instantEnabled: !!document.getElementById('adminAlertInstantEnabled')?.checked,
                consolidated: !!document.getElementById('adminAlertConsolidated')?.checked,
                leadMinutes: document.getElementById('adminAlertLeadMinutes')?.value || 30,
                brand: document.getElementById('adminAlertBrand')?.value || 'Havoc Sim Podium',
                template: document.getElementById('adminAlertTemplate')?.value || 'havoc_admin_booking_reminder'
            })
        });
        if (res.ok) alert('Admin alert settings saved!');
        else alert('Failed to save admin alert settings.');
    } catch (e) {
        alert('Network error saving admin alert settings.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = orig; }
    }
};

window.sendTestAdminAlert = async function() {
    const phone = document.getElementById('adminAlertTestPhone')?.value.trim();
    if (!phone) return alert('Please enter a phone number to send the test alert.');
    const btn = document.getElementById('adminAlertTestBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
    try {
        const res = await fetchAuth('/api/admin/admin-alert-test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                phone,
                brand: document.getElementById('adminAlertBrand')?.value || 'Havoc Sim Podium',
                template: document.getElementById('adminAlertTemplate')?.value || 'havoc_admin_booking_reminder'
            })
        });
        const data = await res.json();
        if (res.ok) alert(data.message || 'Test alert sent!');
        else alert(data.error || 'Failed to send test alert.');
    } catch (e) {
        alert('Network error sending test alert.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = orig; }
    }
};

window.runAdminUpcomingAlertsNow = async function() {
    const btn = document.getElementById('runAdminPollerBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Checking...'; }
    try {
        const res = await fetch('/api/cron/admin-upcoming-alerts');
        const data = await res.json().catch(() => ({}));
        if (res.ok) alert(data.message || 'Upcoming alerts check completed!');
        else alert(data.error || 'Failed to run upcoming alerts check.');
    } catch (e) {
        alert('Network error running upcoming alerts check.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = orig; }
    }
};

document.addEventListener('DOMContentLoaded', loadAdminAlertSettings);

async function loadDeskPayLinkSettings() {
    try {
        const res = await fetchAuth('/api/admin/desk-paylink-settings');
        if (!res.ok) return;
        const data = await res.json();
        const b = document.getElementById('deskPayLinkBrand');
        const t = document.getElementById('deskPayLinkTemplate');
        if (b && data.brand) b.value = data.brand;
        if (t && data.template) t.value = data.template;
        if (data.defaultPaymentMethod) {
            const radio = document.querySelector(`input[name="defaultPaymentMethod"][value="${data.defaultPaymentMethod}"]`);
            if (radio) radio.checked = true;
        }
    } catch (e) {}
}

window.saveDeskPayLinkSettings = async function() {
    const btn = document.getElementById('saveDeskPayLinkBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    try {
        const defaultPaymentMethod = document.querySelector('input[name="defaultPaymentMethod"]:checked')?.value || 'online';
        const res = await fetchAuth('/api/admin/desk-paylink-settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                brand: document.getElementById('deskPayLinkBrand')?.value || 'Havoc Sim Podium',
                template: document.getElementById('deskPayLinkTemplate')?.value || 'havoc_payment_link',
                defaultPaymentMethod
            })
        });
        if (res.ok) alert('Desk Payment Link settings saved!');
        else alert('Failed to save Desk Payment Link settings.');
    } catch (e) {
        alert('Network error saving Desk Payment Link settings.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = orig; }
    }
};

document.addEventListener('DOMContentLoaded', loadDeskPayLinkSettings);

let _pilotNotifPhones = [];

function renderPilotNotifPhones() {
    const container = document.getElementById('pilotNotifPhonesList');
    if (!container) return;
    if (!_pilotNotifPhones.length) {
        container.innerHTML = '<div style="color: var(--muted); font-size: 0.82rem;">No pilot notification numbers configured yet.</div>';
        return;
    }
    container.innerHTML = _pilotNotifPhones.map((p, idx) => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:0.5rem 0.75rem; border-radius:8px; border:1px solid var(--border); background:rgba(255,255,255,0.03);">
            <span style="font-family:monospace; font-size:0.88rem;">📞 ${p}</span>
            <button type="button" onclick="removePilotNotifPhone(${idx})" style="background:rgba(239,68,68,0.12); color:#ef4444; border:1px solid rgba(239,68,68,0.3); border-radius:6px; padding:2px 8px; font-size:0.75rem; cursor:pointer;">Remove</button>
        </div>
    `).join('');
}

window.addPilotNotifPhone = function() {
    const input = document.getElementById('pilotNotifPhoneInput');
    const val = (input?.value || '').trim();
    if (!val) return;
    if (!_pilotNotifPhones.includes(val)) _pilotNotifPhones.push(val);
    if (input) input.value = '';
    renderPilotNotifPhones();
};

window.removePilotNotifPhone = function(idx) {
    _pilotNotifPhones.splice(idx, 1);
    renderPilotNotifPhones();
};

async function loadPilotNotifSettings() {
    try {
        const res = await fetchAuth('/api/admin/pilot-notification-settings');
        if (!res.ok) return;
        const data = await res.json();
        _pilotNotifPhones = Array.isArray(data.phones) ? data.phones : [];
        const tpl = document.getElementById('pilotNotifTemplate');
        if (tpl && data.template) tpl.value = data.template;
        const lh = document.getElementById('pilotNotifLeadHours');
        if (lh && data.leadHours) lh.value = String(data.leadHours);
        renderPilotNotifPhones();
    } catch (e) {}
}

window.savePilotNotifSettings = async function() {
    const btn = document.getElementById('savePilotNotifBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    try {
        const res = await fetchAuth('/api/admin/pilot-notification-settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                phones: _pilotNotifPhones,
                template: document.getElementById('pilotNotifTemplate')?.value || 'havoc_pilot_booking_alert',
                leadHours: document.getElementById('pilotNotifLeadHours')?.value || 2
            })
        });
        if (res.ok) alert('Pilot notification settings saved!');
        else alert('Failed to save pilot notification settings.');
    } catch (e) {
        alert('Network error saving pilot notification settings.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = orig; }
    }
};

window.sendTestPilotNotif = async function() {
    const phone = document.getElementById('pilotNotifTestPhone')?.value.trim();
    if (!phone) return alert('Please enter a phone number.');
    const btn = document.getElementById('pilotNotifTestBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
    try {
        const res = await fetchAuth('/api/admin/pilot-notification-test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                phone,
                template: document.getElementById('pilotNotifTemplate')?.value || 'havoc_pilot_booking_alert'
            })
        });
        const data = await res.json();
        if (res.ok && data.success) alert('Test pilot alert sent!');
        else alert(data.error || 'Failed to send test pilot alert');
    } catch (e) {
        alert('Network error');
    }
};

window.saveInstructorReminderSettings = async function() {
    try {
        const res = await fetchAuth('/api/admin/instructor-reminder-settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                enabled: !!document.getElementById('instReminderEnabled')?.checked,
                minutes: document.getElementById('instReminderMinutes')?.value || 30,
                template: document.getElementById('instReminderTemplate')?.value || 'havoc_instructor_reminder'
            })
        });
        if (res.ok) alert('Instructor reminder settings saved!');
        else alert('Failed to save instructor reminder settings.');
    } catch (e) {
        alert('Network error saving instructor reminder settings.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = orig; }
    }
};

window.sendTestInstReminder = async function() {
    const phone = document.getElementById('instReminderTestPhone')?.value.trim();
    if (!phone) return alert('Please enter a phone number.');
    const btn = document.getElementById('instReminderTestBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
    try {
        const res = await fetchAuth('/api/admin/instructor-reminder-test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                phone,
                template: document.getElementById('instReminderTemplate')?.value || 'havoc_instructor_reminder'
            })
        });
        const data = await res.json();
        if (res.ok) alert(data.message || 'Test instructor reminder sent!');
        else alert(data.error || 'Failed to send test instructor reminder.');
    } catch (e) {
        alert('Network error sending test instructor reminder.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = orig; }
    }
};

document.addEventListener('DOMContentLoaded', loadInstReminderSettings);

window.openAdvanceNotificationsModal = function() {
    const modal = document.getElementById('advanceNotificationsModal');
    if (modal) modal.style.display = 'flex';
    renderAdvanceNotificationCandidates();
};

window.closeAdvanceNotificationsModal = function() {
    const modal = document.getElementById('advanceNotificationsModal');
    if (modal) modal.style.display = 'none';
};

window.renderAdvanceNotificationCandidates = function() {
    const list = document.getElementById('advNotifCandidatesList');
    const countEl = document.getElementById('advNotifCandidatesCount');
    if (!list) return;
    const q = (document.getElementById('advNotifModalSearch')?.value || '').trim().toLowerCase();
    const all = Array.isArray(window.allBookings) ? window.allBookings : [];
    const candidates = all.filter(b => {
        const s = (b.status || '').toUpperCase();
        const due = parseFloat(b.amount_due) || 0;
        const isUnpaidOrDue = s === 'PENDING' || due > 0.01;
        if (!isUnpaidOrDue || s === 'CANCELLED' || s === 'REFUNDED') return false;
        if (q) {
            const hay = `${b.customer_name || ''} ${b.customer_phone || ''} ${b.order_id || ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    if (countEl) countEl.textContent = `Showing ${candidates.length} prior booking candidate(s)`;
    if (!candidates.length) {
        listEl.innerHTML = '<div style="text-align: center; padding: 1.5rem; color: var(--muted);">No matching prior booking candidates.</div>';
        return;
    }
    listEl.innerHTML = candidates.map(b => {
        const due = (parseFloat(b.amount_due) > 0 ? parseFloat(b.amount_due) : parseFloat(b.price) || 0).toFixed(2);
        return `<div style="display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: 0.85rem 1rem; border-radius: 10px; border: 1px solid var(--border, #e2e8f0);">
            <div>
                <div style="font-weight: 700; font-size: 0.92rem;">${b.customer_name || 'Guest'} <span style="font-weight: 500; color: var(--muted); font-size: 0.8rem;">• ${b.customer_phone || '-'}</span></div>
                <div style="font-size: 0.78rem; color: var(--muted); margin-top: 2px;">#${b.order_id} • ${b.item_name || ''} • ${b.booking_date || ''} ${b.booking_time || ''}</div>
            </div>
            <div style="display: flex; align-items: center; gap: 0.75rem; flex-shrink: 0;">
                <strong style="color: #ef4444; font-size: 0.9rem;">₹${due}</strong>
                <button type="button" onclick="sendOrderDuePaymentLink('${String(b.order_id || '').split('_')[0] === 'PAID' || String(b.order_id || '').split('_')[0] === 'PAYDUE' ? b.order_id : b.order_id}', ${due})" style="background: #2563EB; color: #fff; border: none; padding: 0.4rem 0.85rem; border-radius: 8px; font-size: 0.78rem; font-weight: 700; cursor: pointer;">🔔 Send Reminder</button>
            </div>
        </div>`;
    }).join('');
};

window.refundPaymentLink = async function(linkId, amount, txnId) {
    if (!confirm(`Are you sure you want to refund ₹${amount} for Payment Link #${linkId} (Txn: ${txnId})?`)) return;
    try {
        const res = await fetchAuth(`/api/admin/payment-links/${encodeURIComponent(linkId)}/refund`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        if (data.emails?.[0] && document.getElementById('fpEmail1')) document.getElementById('fpEmail1').value = data.emails[0];
        if (data.emails?.[1] && document.getElementById('fpEmail2')) document.getElementById('fpEmail2').value = data.emails[1];
    } catch (e) {}
}

window.saveForgotPwSettings = async function() {
    const btn = document.getElementById('saveFpSettingsBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    try {
        const phones = [document.getElementById('fpPhone1')?.value, document.getElementById('fpPhone2')?.value].map(s => (s || '').trim()).filter(Boolean);
        const emails = [document.getElementById('fpEmail1')?.value, document.getElementById('fpEmail2')?.value].map(s => (s || '').trim()).filter(Boolean);
        const res = await fetchAuth('/api/admin/forgot-password-settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phones, emails })
        });
    } catch (e) {
        alert('Network error saving recovery contacts.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = orig; }
    }
};

let _instructorPhonesList = [];
window.renderInstructorPhonesChips = function() {
    const container = document.getElementById('instructorPhonesChips');
    if (!container) return;
    container.innerHTML = _instructorPhonesList.map((p, idx) => `
        <span style="display:inline-flex; align-items:center; gap:6px; padding:3px 9px; border-radius:9999px; background:rgba(16,185,129,0.12); border:1px solid rgba(16,185,129,0.35); color:#059669; font-size:0.78rem; font-weight:700; font-family:monospace;">
            📞 ${p}
            <button type="button" onclick="removeInstructorPhone(${idx})" style="background:none;border:none;color:#ef4444;font-weight:900;cursor:pointer;padding:0;line-height:1;">&times;</button>
        </span>
    `).join('');
};

window.addInstructorPhone = function() {
    const cc = document.getElementById('instructorCountryCode')?.value || '+91';
    const inp = document.getElementById('instructorPhone');
    const raw = (inp?.value || '').trim().replace(/\s+/g, '');
    if (!raw) return;
    const full = raw.startsWith('+') ? raw : `${cc}${raw}`;
    if (!_instructorPhonesList.includes(full)) _instructorPhonesList.push(full);
    if (inp) inp.value = '';
    renderInstructorPhonesChips();
};

window.removeInstructorPhone = function(idx) {
    _instructorPhonesList.splice(idx, 1);
    renderInstructorPhonesChips();
};

let _instDailyPhones = [];

function renderInstDailyPhones() {
    const el = document.getElementById('instDailyPhonesList');
    if (!el) return;
    el.innerHTML = _instDailyPhones.map((p, i) => `
        <span style="display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:9999px;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.35);color:#059669;font-size:0.78rem;font-weight:700;font-family:monospace;">
            📞 ${p} <button type="button" onclick="_instDailyPhones.splice(${i},1);renderInstDailyPhones();" style="background:none;border:none;color:#ef4444;font-weight:900;cursor:pointer;padding:0;">&times;</button>
        </span>
    `).join('');
}

window.addInstDailyPhone = function() {
    const inp = document.getElementById('instDailyPhoneInput');
    const v = (inp?.value || '').trim();
    if (!v) return;
    if (!_instDailyPhones.includes(v)) _instDailyPhones.push(v);
    if (inp) inp.value = '';
    renderInstDailyPhones();
};

async function loadInstDailySettings() {
    try {
        const res = await fetchAuth('/api/admin/instructor-daily-summary-settings');
        if (!res.ok) return;
        const data = await res.json();
        if (document.getElementById('instDailyEnabled')) document.getElementById('instDailyEnabled').checked = !!data.enabled;
        if (document.getElementById('instDailyTime') && data.time) document.getElementById('instDailyTime').value = data.time;
        if (document.getElementById('instDailyTime2') && data.time2) document.getElementById('instDailyTime2').value = data.time2;
        if (document.getElementById('instDailyTemplate') && data.template) document.getElementById('instDailyTemplate').value = data.template;
        _instDailyPhones = Array.isArray(data.phones) ? data.phones : [];
        renderInstDailyPhones();
    } catch (e) {}
}

window.saveInstDailySettings = async function() {
    const btn = document.getElementById('saveInstDailyBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    try {
        const res = await fetchAuth('/api/admin/instructor-daily-summary-settings', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                enabled: !!document.getElementById('instDailyEnabled')?.checked,
                time: document.getElementById('instDailyTime')?.value || '10:00',
                time2: document.getElementById('instDailyTime2')?.value || '17:00',
                template: document.getElementById('instDailyTemplate')?.value || 'havoc_daily_instructor_status',
                phones: _instDailyPhones
            })
        });
        if (res.ok) alert('Daily instructor summary settings saved!');
        else alert('Failed to save settings.');
    } catch (e) { alert('Network error.'); }
    finally { if (btn) { btn.disabled = false; btn.textContent = orig; } }
};

window.sendInstDailySummaryNow = async function() {
    const btn = document.getElementById('sendInstDailyNowBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
    try {
        const res = await fetchAuth('/api/admin/instructor-daily-summary-send', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({})
        });
        const data = await res.json();
        if (res.ok) alert(data.message || 'Summary sent!');
        else alert(data.error || 'Failed to send summary.');
    } catch (e) { alert('Network error.'); }
    finally { if (btn) { btn.disabled = false; btn.textContent = orig; } }
};

document.addEventListener('DOMContentLoaded', loadInstDailySettings);

document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const odv = document.getElementById('order-details-view');
            if (odv) odv.style.display = 'none';
        });
    });
});

window.sendUpcomingPilotBookings = async function() {
    const btn = document.getElementById('sendUpcomingPilotBtn');
    const orig = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
    try {
        const res = await fetchAuth('/api/admin/pilot-notification-send-upcoming', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({})
        });
        const data = await res.json();
        if (res.ok) alert(data.message || 'Upcoming pilot bookings sent!');
        else alert(data.error || 'Failed to send upcoming pilot bookings.');
    } catch (e) {
        alert('Network error sending upcoming pilot bookings.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = orig; }
    }
};

window.restoreAllNoShowsAndProceed = async function() {
    const noShows = (window._deskLookupBookings || []).filter(b => b.status === 'NO_SHOW');
    if (!noShows.length) return;
    const btn = document.getElementById('allowAllNoShowBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Allowing...'; }
    try {
        for (const b of noShows) {
            await fetchAuth(`/api/admin/bookings/${b.id}/status`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: 'PAID' })
            });
        }
        if (typeof window.lookupCustomerBookings === 'function') await window.lookupCustomerBookings();
        if (typeof window.confirmDirectDeskCheckIn === 'function') window.confirmDirectDeskCheckIn();
    } catch (e) {
        alert('Error restoring No-Show sessions.');
        if (btn) { btn.disabled = false; btn.textContent = '✓ Allow All Check-In'; }
    }
};

window.openRescheduleLinkModal = function(orderId) {
    const cleanId = String(orderId || '').replace(/^#+/, '').replace(/_\d+$/, '');
    const order = (window.allBookings || []).find(b => String(b.order_id || '').replace(/^#+/, '') === cleanId || (b.items || []).some(it => String(it.order_id || '').replace(/^#+/, '').startsWith(cleanId)));
    const defaultPhone = order?.phone || order?.customer_phone || '';
    const defaultEmail = order?.email || order?.customer_email || '';

    let modal = document.getElementById('rescheduleLinkModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'rescheduleLinkModal';
        modal.className = 'modal-overlay';
        modal.style.zIndex = '10005';
        document.body.appendChild(modal);
    }
    modal.style.display = 'flex';
    modal.innerHTML = `
        <div class="modal-box" style="max-width:460px;width:92%;background:#fff;color:#0f172a;border-radius:16px;padding:1.5rem;box-shadow:0 25px 60px rgba(15,23,42,0.25);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">
                <h3 style="margin:0;font-size:1.15rem;font-weight:800;">🔗 Send Reschedule Link</h3>
                <button type="button" onclick="document.getElementById('rescheduleLinkModal').style.display='none'" style="background:none;border:none;font-size:1.4rem;cursor:pointer;color:#64748b;">&times;</button>
            </div>
            <p style="font-size:0.82rem;color:#64748b;margin:0 0 1rem 0;">Order <strong>#${escapeHtml(cleanId)}</strong> • Valid for 48 hours. Confirm or edit recipient details below:</p>
            <div style="margin-bottom:0.85rem;">
                <label style="display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;">WhatsApp Number</label>
                <input type="text" id="rlPhoneInput" value="${escapeHtml(defaultPhone)}" placeholder="+91 9876543210" style="width:100%;padding:0.65rem 0.85rem;border:1px solid #cbd5e1;border-radius:8px;font-size:0.9rem;">
            </div>
            <div style="margin-bottom:1rem;">
                <label style="display:block;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:4px;">Email Address (Optional)</label>
                <input type="email" id="rlEmailInput" value="${escapeHtml(defaultEmail)}" placeholder="customer@email.com" style="width:100%;padding:0.65rem 0.85rem;border:1px solid #cbd5e1;border-radius:8px;font-size:0.9rem;">
            </div>
            <div id="rlResultBox" style="display:none;margin-bottom:1rem;padding:0.85rem;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;"></div>
            <div id="rlActionsRow" style="display:flex;gap:8px;justify-content:flex-end;">
                <button type="button" onclick="document.getElementById('rescheduleLinkModal').style.display='none'" style="padding:0.6rem 1rem;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-weight:600;cursor:pointer;">Cancel</button>
                <button type="button" id="rlGenerateBtn" onclick="submitGenerateRescheduleLink('${escapeHtml(cleanId)}')" style="padding:0.6rem 1.2rem;border-radius:8px;border:none;background:#e11d24;color:#fff;font-weight:700;cursor:pointer;">Generate &amp; Send</button>
            </div>
        </div>
    `;
};

window.submitGenerateRescheduleLink = async function(orderId) {
    const btn = document.getElementById('rlGenerateBtn');
    const phone = (document.getElementById('rlPhoneInput')?.value || '').trim();
    const email = (document.getElementById('rlEmailInput')?.value || '').trim();
    const box = document.getElementById('rlResultBox');
    if (btn) { btn.textContent = 'Sending...'; btn.disabled = true; }
    try {
        const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/reschedule-link`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone, email })
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Failed');
        const waText = encodeURIComponent(`Hi! Use this link to reschedule your Havoc Sim Podium booking (#${orderId}): ${data.link}`);
        const waDigits = phone.replace(/\D/g, '');
        const waUrl = `https://wa.me/${waDigits.length === 10 ? '91' + waDigits : waDigits}?text=${waText}`;
        if (box) {
            box.style.display = 'block';
            box.innerHTML = `
                <div style="font-size:0.8rem;font-weight:700;color:#059669;margin-bottom:6px;">
                    ✓ Link Generated ${data.whatsappSent ? '• WhatsApp Sent' : ''}${data.emailSent ? ' • Email Sent' : ''}
                </div>
                <div style="font-family:monospace;font-size:0.75rem;word-break:break-all;background:#fff;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;margin-bottom:8px;">${escapeHtml(data.link)}</div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" onclick="navigator.clipboard.writeText('${escapeHtml(data.link)}'); alert('Link copied!');" style="padding:0.45rem 0.85rem;border-radius:6px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-size:0.78rem;font-weight:700;cursor:pointer;">📋 Copy Link</button>
                    <a href="${waUrl}" target="_blank" style="padding:0.45rem 0.85rem;border-radius:6px;background:#25D366;color:#000;font-size:0.78rem;font-weight:700;text-decoration:none;">📲 Send on WhatsApp</a>
                </div>
            `;
        }
        if (btn) btn.style.display = 'none';
    } catch (e) {
        alert(e.message || 'Failed to generate reschedule link');
        if (btn) { btn.textContent = 'Generate & Send'; btn.disabled = false; }
    }
};

window.markOrderReconciled = async function(orderId) {
    if (!confirm(`Mark Order #${orderId} as Reconciled (Paid & Verified by CA)?`)) return;
    try {
        const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/reconcile`, { method: 'POST' });
        const data = await res.json();
        if (res.ok && data.success) {
            alert('✅ Order marked as Reconciled.');
            if (typeof loadBookings === 'function') await loadBookings();
            if (typeof openOrderDetails === 'function') openOrderDetails(orderId);
        } else {
            alert(data.error || 'Only Super Admin can reconcile orders.');
        }
    } catch (e) {
        alert('Network error reconciling order');
    }
};

window.approveWaitingBooking = async function(orderId) {
    if (!confirm(`Approve & mark Order #${orderId} as adjusted?`)) return;
    try {
        const res = await fetchAuth(`/api/admin/bookings/${encodeURIComponent(orderId)}/approve-waiting`, { method: 'POST' });
        const data = await res.json();
        if (res.ok && data.success) {
            alert('✅ Booking approved and moved out of Waiting List.');
            if (typeof loadBookings === 'function') await loadBookings();
            if (typeof openOrderDetails === 'function') openOrderDetails(orderId);
        } else {
            alert(data.error || 'Failed to approve booking');
        }
    } catch (e) {
        alert('Network error approving booking');
    }
};

window.syncDistrictNow = async function() {
    const btn = document.getElementById('headerSyncDistrictBtn');
    const orig = btn ? btn.innerHTML : 'Sync District';
    if (btn) { btn.innerHTML = 'Syncing...'; btn.disabled = true; }
    try {
        const res = await fetchAuth('/api/admin/district/sync', { method: 'POST' });
        const d = await res.json();
        alert(`District Sync: scanned ${d.scanned || 0} / imported ${d.imported || 0} / skipped ${d.skipped || 0} / failed ${d.failed || 0}${d.error ? ' (' + d.error + ')' : ''}`);
        if (typeof loadBookings === 'function') loadBookings();
    } catch (e) {
        alert('District sync failed');
    } finally {
        if (btn) { btn.innerHTML = orig; btn.disabled = false; }
    }
};

window._bookingsSourceFilter = 'all';
window.setBookingsSourceFilter = function(src) {
    window._bookingsSourceFilter = src;
    const allBtn = document.getElementById('filterSourceAllBtn');
    const dzBtn = document.getElementById('filterSourceDistrictBtn');
    const waitBtn = document.getElementById('filterSourceWaitingBtn');
    const recBtn = document.getElementById('filterSourceReconciledBtn');
    [allBtn, dzBtn, waitBtn, recBtn].forEach(b => {
        if (!b) return;
        b.style.background = 'var(--input-bg)'; b.style.color = 'var(--text)'; b.style.borderColor = 'var(--border)';
    });
    if (src === 'district' && dzBtn) {
        dzBtn.style.background = '#7c3aed'; dzBtn.style.color = '#fff'; dzBtn.style.borderColor = '#7c3aed';
    } else if (src === 'waiting' && waitBtn) {
        waitBtn.style.background = '#d97706'; waitBtn.style.color = '#fff'; waitBtn.style.borderColor = '#d97706';
    } else if (src === 'reconciled' && recBtn) {
        recBtn.style.background = '#059669'; recBtn.style.color = '#fff'; recBtn.style.borderColor = '#059669';
    } else if (allBtn) {
        allBtn.style.background = '#e11d24'; allBtn.style.color = '#fff'; allBtn.style.borderColor = '#e11d24';
    }
    if (typeof renderBookings === 'function' && Array.isArray(window.allBookings)) {
        let list = window.allBookings;
        if (src === 'district') {
            list = window.allBookings.filter(b =>
                String(b.tags || '').includes('District Zomato') ||
                String(b.payment_ref || '').toUpperCase().startsWith('DISTRICT ZOMATO:') ||
                (b.items || []).some(it => String(it.tags || '').includes('District Zomato') || String(it.payment_ref || '').toUpperCase().startsWith('DISTRICT ZOMATO:'))
            );
        } else if (src === 'waiting') {
            list = window.allBookings.filter(b =>
                String(b.tags || '').includes('Waiting List') ||
                (b.items || []).some(it => String(it.tags || '').includes('Waiting List'))
            );
        } else if (src === 'reconciled') {
            list = window.allBookings.filter(b =>
                String(b.tags || '').includes('[Reconciled]') ||
                (b.items || []).some(it => String(it.tags || '').includes('[Reconciled]'))
            );
        }
        renderBookings(list);
    }
};

window.sendTestWhatsAppTemplate = async function(tpl, label) {
    const phone = (document.getElementById('testWaPhoneInput')?.value || '').trim();
    const statusBox = document.getElementById('testWaStatusBox');
    if (!phone || phone.replace(/\D/g, '').length < 10) {
        alert('Please enter a valid 10+ digit phone number.');
        return false;
    }
    if (statusBox) {
        statusBox.style.display = 'flex';
        statusBox.style.background = 'rgba(148,163,184,0.12)';
        statusBox.style.border = '1px solid var(--border)';
        statusBox.style.color = 'var(--text-primary, #fff)';
        statusBox.innerHTML = `<span>${label || tpl}</span><span>Sending...</span>`;
    }
    try {
        const res = await fetchAuth('/api/admin/settings/test-whatsapp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ template: tpl, phone })
        });
        const data = await res.json();
        if (res.ok && data.success) {
            if (statusBox) {
                statusBox.style.background = '#ecfdf5';
                statusBox.style.border = '1px solid #a7f3d0';
                statusBox.style.color = '#047857';
                statusBox.innerHTML = `<span>${label || tpl}</span><span>Sent ✓</span>`;
            }
            return true;
        } else {
            if (statusBox) {
                statusBox.style.background = '#fef2f2';
                statusBox.style.border = '1px solid #fecaca';
                statusBox.style.color = '#b91c1c';
                statusBox.innerHTML = `<span>${label || tpl}</span><span>Failed: ${data.error || 'Error'}</span>`;
            }
            return false;
        }
    } catch (e) {
        if (statusBox) {
            statusBox.style.background = '#fef2f2';
            statusBox.style.border = '1px solid #fecaca';
            statusBox.style.color = '#b91c1c';
            statusBox.innerHTML = `<span>${label || tpl}</span><span>Network error</span>`;
        }
        return false;
    }
};

window.sendAllTestWhatsApp = async function() {
    const btn = document.getElementById('sendAllWaBtn');
    const templates = [
        ['simpodium_booking_confirmation', 'Booking Confirmation'],
        ['havoc_payment_link', 'Payment Link'],
        ['havoc_advance_booking_reminder', 'Advance Reminder'],
        ['havoc_pilot_booking_alert', 'Pilot Booking Alert'],
        ['havoc_instructor_reminder', 'Instructor Prior Reminder'],
        ['havoc_daily_instructor_status_4v', 'Daily Instructor Status'],
        ['havoc_admin_booking_reminder', 'Admin 30m Alert'],
        ['desk_checkin_otp', 'OTP Message']
    ];
    const phone = (document.getElementById('testWaPhoneInput')?.value || '').trim();
    const statusBox = document.getElementById('testWaStatusBox');
    if (!phone || phone.replace(/\D/g, '').length < 10) {
        alert('Please enter a valid 10+ digit phone number.');
        return;
    }
    const orig = btn ? btn.innerHTML : '✈️ Send All (8)';
    if (btn) { btn.innerHTML = 'Sending All...'; btn.disabled = true; }
    const results = [];
    for (const [tpl, label] of templates) {
        try {
            const res = await fetchAuth('/api/admin/settings/test-whatsapp', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ template: tpl, phone })
            });
            const data = await res.json();
            results.push({ label, ok: !!(res.ok && data.success), msg: (res.ok && data.success) ? 'Sent ✓' : (data.error || 'Error') });
        } catch (e) {
            results.push({ label, ok: false, msg: 'Network error' });
        }
    }
    if (statusBox) {
        statusBox.style.display = 'block';
        statusBox.style.background = 'rgba(148,163,184,0.08)';
        statusBox.style.border = '1px solid var(--border)';
        statusBox.innerHTML = results.map(r => `
            <div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;color:${r.ok ? '#059669' : '#dc2626'};font-size:0.82rem;">
                <strong>${r.label}</strong>
                <span>${r.msg}</span>
            </div>
        `).join('');
    }
    if (btn) { btn.innerHTML = orig; btn.disabled = false; }
};

window.sendTestAdminEmail = async function() {
    const btn = document.getElementById('sendTestAdminEmailBtn');
    const input = document.getElementById('testAdminEmailInput');
    const toEmail = (input?.value || '').trim() || 'havochobbysim@gmail.com';
    const origText = btn ? btn.innerHTML : '📧 Send Test Email';
    if (btn) { btn.innerHTML = 'Sending...'; btn.disabled = true; }
    try {
        const res = await fetchAuth('/api/admin/settings/test-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ to: toEmail })
        });
        const data = await res.json();
        if (res.ok && data.success) {
            alert(`✅ Test admin email sent to ${data.to}`);
        } else {
            alert(`❌ Failed: ${data.error || 'Unknown error'}`);
        }
    } catch (e) {
        alert('❌ Network error sending test email');
    } finally {
        if (btn) { btn.innerHTML = origText; btn.disabled = false; }
    }
};

window.toggleInstructorPilotBookings = async function(id, enabled) {
    try {
        const res = await fetchAuth(`/api/admin/instructors/${id}/pilot-bookings`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ can_view_pilot_bookings: enabled ? 1 : 0 })
        });
        if (!res.ok) alert('Failed to update Pilot Bookings access');
    } catch (e) {
        alert('Network error updating Pilot Bookings access');
    }
};

let _adminPilotViewMode = 'table';
let _adminPilotSlotFilter = 'all';

function _adminFormatMonthDay(d) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[d.getMonth()]} ${d.getDate()}`;
}

function _adminMatchesMonthDay(bookingDateStr, targetDate) {
    if (!bookingDateStr) return false;
    return bookingDateStr.toLowerCase().includes(_adminFormatMonthDay(targetDate).toLowerCase());
}

function _adminParseStartMinutes(timeStr) {
    if (!timeStr) return 0;
    const m = String(timeStr).match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
    if (!m) return 0;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2] || '0', 10);
    const mer = m[3].toUpperCase();
    if (mer === 'PM' && h !== 12) h += 12;
    if (mer === 'AM' && h === 12) h = 0;
    return h * 60 + min;
}

window.switchAdminPilotView = function(mode) {
    _adminPilotViewMode = mode;
    const tableWrap = document.getElementById('pilotTableViewContainer');
    const slotWrap = document.getElementById('pilotSlotViewContainer');
    const tableBtn = document.getElementById('pilotViewTableBtn');
    const slotsBtn = document.getElementById('pilotViewSlotsBtn');
    if (!tableWrap || !slotWrap) return;
    if (mode === 'slots') {
        tableWrap.style.display = 'none';
        slotWrap.style.display = 'block';
        if (slotsBtn) { slotsBtn.style.background = '#e11d24'; slotsBtn.style.color = '#fff'; slotsBtn.style.borderColor = '#e11d24'; }
        if (tableBtn) { tableBtn.style.background = 'var(--input-bg)'; tableBtn.style.color = 'var(--text)'; tableBtn.style.borderColor = 'var(--border)'; }
        renderAdminPilotSlotView();
    } else {
        slotWrap.style.display = 'none';
        tableWrap.style.display = 'block';
        if (tableBtn) { tableBtn.style.background = '#e11d24'; tableBtn.style.color = '#fff'; tableBtn.style.borderColor = '#e11d24'; }
        if (slotsBtn) { slotsBtn.style.background = 'var(--input-bg)'; slotsBtn.style.color = 'var(--text)'; slotsBtn.style.borderColor = 'var(--border)'; }
    }
};

window.setAdminPilotSlotFilter = function(filter) {
    _adminPilotSlotFilter = filter;
    renderAdminPilotSlotView();
};

function renderAdminPilotSlotView() {
    const container = document.getElementById('pilotSlotViewContainer');
    if (!container) return;

    const flatSlots = [];
    (_allPilotBookings || []).forEach(b => {
        if (Array.isArray(b.slots) && b.slots.length) {
            b.slots.forEach(s => {
                flatSlots.push({
                    order_id: s.order_id || b.order_id || '',
                    name: b.name || 'Pilot',
                    item_name: s.item_name || b.item_name || 'Simulator',
                    booking_date: s.booking_date || b.booking_date || 'Unscheduled',
                    booking_time: s.booking_time || b.booking_time || '',
                    status: s.status || b.status || 'PAID'
                });
            });
        } else {
            flatSlots.push({
                order_id: b.order_id || '',
                name: b.name || 'Pilot',
                item_name: b.item_name || 'Simulator',
                booking_date: b.booking_date || 'Unscheduled',
                booking_time: b.booking_time || '',
                status: b.status || 'PAID'
            });
        }
    });

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const todaySlots = flatSlots.filter(s => _adminMatchesMonthDay(s.booking_date, today));
    const tomorrowSlots = flatSlots.filter(s => _adminMatchesMonthDay(s.booking_date, tomorrow));

    let filtered = flatSlots;
    if (_adminPilotSlotFilter === 'today') filtered = todaySlots;
    else if (_adminPilotSlotFilter === 'tomorrow') filtered = tomorrowSlots;
    else if (_adminPilotSlotFilter.startsWith('date:')) {
        const target = _adminPilotSlotFilter.slice(5);
        filtered = flatSlots.filter(s => s.booking_date === target);
    }

    const groups = new Map();
    filtered.forEach(s => {
        if (!groups.has(s.booking_date)) groups.set(s.booking_date, []);
        groups.get(s.booking_date).push(s);
    });
    groups.forEach(items => {
        items.sort((a, b) => _adminParseStartMinutes(a.booking_time) - _adminParseStartMinutes(b.booking_time));
    });

    const uniqueDates = Array.from(new Set(flatSlots.map(s => s.booking_date)));
    const btnStyle = (active) => active
        ? 'background:#e11d24;color:#fff;border:1px solid #e11d24;border-radius:8px;padding:0.4rem 0.85rem;font-size:0.82rem;font-weight:600;cursor:pointer;'
        : 'background:var(--input-bg);color:var(--text);border:1px solid var(--border);border-radius:8px;padding:0.4rem 0.85rem;font-size:0.82rem;font-weight:600;cursor:pointer;';

    container.innerHTML = `
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;margin-bottom:1.1rem;">
            <button type="button" onclick="setAdminPilotSlotFilter('all')" style="${btnStyle(_adminPilotSlotFilter === 'all')}">All (${flatSlots.length})</button>
            <button type="button" onclick="setAdminPilotSlotFilter('today')" style="${btnStyle(_adminPilotSlotFilter === 'today')}">Today (${todaySlots.length})</button>
            <button type="button" onclick="setAdminPilotSlotFilter('tomorrow')" style="${btnStyle(_adminPilotSlotFilter === 'tomorrow')}">Tomorrow (${tomorrowSlots.length})</button>
            <select onchange="if(this.value) setAdminPilotSlotFilter('date:' + this.value); else setAdminPilotSlotFilter('all');" style="background:var(--input-bg);color:var(--text);border:1px solid var(--border);border-radius:8px;padding:0.4rem 0.7rem;font-size:0.82rem;font-weight:600;">
                <option value="">Filter by Date...</option>
                ${uniqueDates.map(d => `<option value="${d}" ${_adminPilotSlotFilter === 'date:' + d ? 'selected' : ''}>${d}</option>`).join('')}
            </select>
        </div>
        <div style="display:flex;flex-direction:column;gap:1.1rem;">
            ${groups.size ? Array.from(groups.entries()).map(([dateLabel, items]) => {
                const isToday = _adminMatchesMonthDay(dateLabel, today);
                const isTomorrow = _adminMatchesMonthDay(dateLabel, tomorrow);
                const badge = isToday ? '<span style="background:#fee2e2;color:#b91c1c;padding:0.15rem 0.5rem;border-radius:999px;font-size:0.72rem;font-weight:700;margin-left:0.4rem;">TODAY</span>'
                    : (isTomorrow ? '<span style="background:#fef3c7;color:#b45309;padding:0.15rem 0.5rem;border-radius:999px;font-size:0.72rem;font-weight:700;margin-left:0.4rem;">TOMORROW</span>' : '');
                return `<div>
                    <div style="font-size:0.85rem;font-weight:700;color:var(--text);margin-bottom:0.5rem;padding-bottom:0.3rem;border-bottom:1px solid var(--border);">
                        📅 ${dateLabel}${badge} <span style="color:var(--muted);font-weight:500;">(${items.length})</span>
                    </div>
                    <div style="display:grid;gap:0.65rem;">
                        ${items.map(s => `
                            <div style="padding:0.85rem 1rem;border:1px solid var(--border);border-radius:10px;display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;background:var(--card-bg);">
                                <div>
                                    <strong style="font-size:0.95rem;">⏰ ${s.booking_time || 'Slot'}</strong> • <strong>${s.name}</strong> <span style="color:var(--muted);font-size:0.8rem;">#${s.order_id}</span>
                                    <div style="font-size:0.82rem;color:var(--muted);margin-top:2px;">🎮 ${s.item_name}</div>
                                </div>
                                <span style="padding:3px 10px;border-radius:9999px;font-size:0.75rem;font-weight:700;background:#dcfce7;color:#166534;">${s.status}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>`;
            }).join('') : '<div style="color:var(--muted);padding:1.5rem;text-align:center;">No pilot bookings for this filter.</div>'}
        </div>
    `;
}
