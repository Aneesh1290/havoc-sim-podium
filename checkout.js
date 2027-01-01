
// --- STRICT COUNTRY PHONE FORMAT ENFORCEMENT ---
const COUNTRY_PHONE_CONFIG = {
    '+91': { min: 10, max: 10, placeholder: '9876543210', pattern: /^[6-9]\d{9}$/, desc: '10 digits starting with 6-9' },
    '+1':  { min: 10, max: 10, placeholder: '2025550123', pattern: /^\d{10}$/, desc: '10 digits' },
    '+44': { min: 10, max: 10, placeholder: '7911123456', pattern: /^\d{10}$/, desc: '10 digits' },
    '+971':{ min: 9,  max: 9,  placeholder: '501234567',  pattern: /^\d{9}$/, desc: '9 digits' },
    '+65': { min: 8,  max: 8,  placeholder: '81234567',   pattern: /^\d{8}$/, desc: '8 digits' },
    '+61': { min: 9,  max: 9,  placeholder: '412345678',  pattern: /^\d{9}$/, desc: '9 digits' }
};

function getSelectedCountryConfig() {
    const codeSelect = document.getElementById('co-country-code');
    const dial = codeSelect ? codeSelect.value.trim() : '+91';
    return COUNTRY_PHONE_CONFIG[dial] || { min: 7, max: 15, placeholder: 'Phone Number', pattern: /^\d{7,15}$/, desc: 'valid phone digits' };
}

function initPhoneValidation() {
    const phoneInput = document.getElementById('co-phone');
    const codeSelect = document.getElementById('co-country-code');
    if (!phoneInput) return;

    function applyConfig() {
        const conf = getSelectedCountryConfig();
        phoneInput.maxLength = conf.max;
        if (conf.placeholder) phoneInput.placeholder = 'e.g. ' + conf.placeholder;
        // Trim if already longer
        let digits = phoneInput.value.replace(/\D/g, '');
        if (digits.length > conf.max) {
            digits = digits.slice(0, conf.max);
        }
        phoneInput.value = digits;
    }

    phoneInput.addEventListener('input', function(e) {
        const conf = getSelectedCountryConfig();
        let digits = this.value.replace(/\D/g, '');
        if (digits.length > conf.max) {
            digits = digits.slice(0, conf.max);
        }
        this.value = digits;
    });

    phoneInput.addEventListener('keydown', function(e) {
        const conf = getSelectedCountryConfig();
        const allowedKeys = ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Home', 'End'];
        if (allowedKeys.includes(e.key) || e.ctrlKey || e.metaKey) return;
        if (!/^\d$/.test(e.key)) {
            e.preventDefault();
            return;
        }
        const selStart = this.selectionStart;
        const selEnd = this.selectionEnd;
        const currentLength = this.value.length;
        if (currentLength >= conf.max && selStart === selEnd) {
            e.preventDefault();
        }
    });

    if (codeSelect) {
        codeSelect.addEventListener('change', applyConfig);
    }
    applyConfig();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPhoneValidation);
} else {
    initPhoneValidation();
}
// --- END STRICT COUNTRY PHONE FORMAT ENFORCEMENT ---

// =============================================
// CHECKOUT PAGE LOGIC
// =============================================

// Backend URL -- Replace with deployed server URL in production
const BACKEND_URL = "";

document.addEventListener("DOMContentLoaded", async () => {

    // Check if opened via Staff WhatsApp Pay-at-Desk link
    const urlParams = new URLSearchParams(window.location.search);
    let deskPassToken = urlParams.get('desk_pass');
    if (!deskPassToken) {
        deskPassToken = localStorage.getItem('havoc_active_desk_pass');
    }
    window._deskPassToken = deskPassToken || null;

    if (deskPassToken) {
        try {
            const verifyRes = await fetch(`${BACKEND_URL}/api/desk-booking/verify/${deskPassToken}`);
            const passData = await verifyRes.json();
            if (verifyRes.ok && passData.success) {
                // Pre-fill phone, name, and staff remark
                if (passData.staff_remark) {
                    const remarkEl = document.getElementById('co-staff-remark');
                    if (remarkEl) remarkEl.value = passData.staff_remark;
                }
                if (passData.phone) {
                    const phoneInput = document.getElementById('co-phone');
                    const codeSelect = document.getElementById('co-country-code');
                    let p = passData.phone.trim();
                    let matchedCode = null;
                    let remainingDigits = p.replace(/\D/g, '');

                    if (codeSelect && codeSelect.options) {
                        // Sort options descending by code length so +971 is matched before +9
                        const codes = Array.from(codeSelect.options)
                            .map(o => o.value)
                            .filter(Boolean)
                            .sort((a, b) => b.length - a.length);

                        for (const code of codes) {
                            const digits = code.replace(/\D/g, '');
                            if (p.startsWith(code) || remainingDigits.startsWith(digits)) {
                                matchedCode = code;
                                if (p.startsWith(code)) {
                                    remainingDigits = p.slice(code.length).replace(/\D/g, '');
                                } else {
                                    remainingDigits = remainingDigits.slice(digits.length);
                                }
                                break;
                            }
                        }
                    }

                    if (matchedCode && codeSelect) {
                        codeSelect.value = matchedCode;
                    }
                    if (phoneInput) {
                        phoneInput.value = remainingDigits;
                    }
                }
                if (passData.name) {
                    const nameInput = document.getElementById('co-name');
                    if (nameInput) nameInput.value = passData.name;
                }

                // Show special banner
                const banner = document.getElementById('deskPassBanner');
                if (banner) banner.style.display = 'block';

                window._isDeskPassMode = true;
            } else {
                alert(passData.error || 'This Pay-at-Desk link is invalid or expired.');
            }
        } catch (e) {
            console.error('[Desk Pass Verify Error]', e);
        }
    }

    // Prefill pilot details if coming from pilot verification
    try {
        const pilotCustRaw = localStorage.getItem("havoc_pilot_customer");
        if (pilotCustRaw) {
            const pCust = JSON.parse(pilotCustRaw);
            if (pCust.name && document.getElementById('co-name')) {
                document.getElementById('co-name').value = pCust.name;
            }
            if (pCust.email && document.getElementById('co-email')) {
                document.getElementById('co-email').value = pCust.email;
            }
            if (pCust.phone && document.getElementById('co-phone')) {
                let cleanPhone = pCust.phone.replace(/\D/g, '');
                if (cleanPhone.length > 10) cleanPhone = cleanPhone.slice(-10);
                document.getElementById('co-phone').value = cleanPhone;
            }
        }
    } catch(e) {}

    // ---- 1. Load cart from localStorage & Render IMMEDIATELY (Instant 0ms display) ----
    let raw = localStorage.getItem("havoc_cart");
    let cart = raw ? JSON.parse(raw) : [];
    
    // Migration fallback
    if (cart && !Array.isArray(cart)) {
        if (cart.itemName) cart = [cart];
        else cart = [];
    }

    if (!cart || cart.length === 0) {
        if (deskPassToken) {
            window.location.href = `/book?desk_pass=${encodeURIComponent(deskPassToken)}`;
        } else {
            window.location.href = "/book";
        }
        return;
    }

    // Populate Order Summary immediately
    const itemsContainer = document.getElementById("co-items-container");
    const subtotalEl     = document.getElementById("co-subtotal");
    const gstEl          = document.getElementById("co-gst");
    const totalEl        = document.getElementById("co-total");
    const payBtnLabelEl  = document.getElementById("payBtnLabel");

    let originalPrice = 0;
    let appliedDiscount = 0;
    let finalAmount = 0;
    let selectedPaymentMethod = 'cod'; // default

    function renderCartItems(productMap = {}) {
        if (!itemsContainer) return;
        itemsContainer.innerHTML = "";
        originalPrice = 0;
        cart.forEach((item, index) => {
            const priceVal = parseFloat((item.itemPrice || "0").replace(/[^\d.]/g, ""));
            const instFee = item.instructorFee ? parseFloat(item.instructorFee) : 0;
            const itemTotal = (isNaN(priceVal) ? 0 : priceVal) + instFee;
            originalPrice += itemTotal;
            
            const div = document.createElement("div");
            div.className = "summary-item";
            div.innerHTML = `
                <img id="co-item-img-${index}" src="${productMap[item.itemName] || item.itemImage || 'havoc_logo.png'}" alt="Simulator" class="summary-img">
                <div class="summary-details" style="width: 100%; min-width: 0;">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; margin-bottom: 0.2rem; min-width: 0;">
                        <strong id="co-item-name-${index}" style="min-width: 0; word-break: break-word;">${item.itemName}</strong>
                        <span class="summary-price" style="font-size: 1rem; white-space: nowrap; flex-shrink: 0;">₹${(isNaN(priceVal) ? 0 : priceVal).toFixed(2)}</span>
                    </div>
                    <span id="co-item-date-${index}" class="summary-meta">Date: ${item.dateLabel}</span>
                    <span id="co-item-time-${index}" class="summary-meta">Slot: ${item.slot}</span>
                    ${item.players === 2 ? `
                    <div style="display:flex; align-items:center; gap:0.4rem; margin:0.3rem 0; flex-wrap: wrap;">
                        <span style="color:var(--gold); font-size:0.75rem; background:rgba(229,184,105,0.12); border:1px solid rgba(229,184,105,0.3); padding:2px 8px; border-radius:12px; font-weight:600;">👥 2 Players (Combo)</span>
                        ${item.playerTwoName ? `<span style="font-size:0.75rem; color:#aaa;">P2: ${item.playerTwoName}</span>` : ''}
                    </div>` : ''}
                    ${item.instructor ? `
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 0.4rem; padding-top: 0.4rem; border-top: 1px dashed rgba(255,255,255,0.1); gap: 0.5rem;">
                        <span id="co-item-instructor-${index}" class="summary-meta" style="color: var(--gold); margin: 0; min-width: 0; word-break: break-word;">👨‍✈️ Instructor: ${item.instructor.name}</span>
                        <span style="color: var(--gold); font-size: 0.9rem; font-weight: 500; white-space: nowrap; flex-shrink: 0;">+₹${instFee.toFixed(2)}</span>
                    </div>
                    ` : ''}
                </div>
            `;
            itemsContainer.appendChild(div);
        });
        updatePricing();
    }

    function updatePricing() {
        let taxableAmount = originalPrice - appliedDiscount;
        if (taxableAmount < 0) taxableAmount = 0;
        
        let gstAmount = taxableAmount * 0.18;
        finalAmount = taxableAmount + gstAmount;

        if (subtotalEl) subtotalEl.innerText = `₹${originalPrice.toFixed(2)}`;
        if (gstEl) gstEl.innerText = `₹${gstAmount.toFixed(2)}`;
        if (totalEl) totalEl.innerText = `₹${finalAmount.toFixed(2)}`;
        
        const paymentSection = document.getElementById('co-payment-section');

        // If coupon makes it 100% free (₹0.00) or HAVOCPILOT coupon applied
        if (finalAmount <= 0) {
            if (paymentSection) {
                paymentSection.style.display = 'none';
            }
            if (payBtnLabelEl) {
                payBtnLabelEl.innerText = "BOOK NOW";
            }
        } else {
            if (paymentSection) {
                paymentSection.style.display = 'block';
            }
            if (payBtnLabelEl) {
                if (selectedPaymentMethod === 'cod' || Number(amount) <= 0) {
                    payBtnLabelEl.innerText = "BOOK & PAY AT DESK";
                } else {
                    payBtnLabelEl.innerText = `PAY ₹${finalAmount.toFixed(2)}`;
                }
            }
        }
    }

    // Read cached product images from localStorage for instant 0ms photo display
    let cachedImages = {};
    try {
        cachedImages = JSON.parse(localStorage.getItem("havoc_product_images")) || {};
    } catch(e) {}

    // Render immediately using local cart info + cached images (0ms latency!)
    renderCartItems(cachedImages);

    // Fetch fresh products catalog, payment settings, and optional admin/staff session check
    const adminToken = localStorage.getItem("admin_token");
    const adminSessionPromise = adminToken
        ? fetch(BACKEND_URL + "/api/admin/me", { headers: { "Authorization": `Bearer ${adminToken}` }, credentials: "include" }).then(r => r.ok).catch(() => false)
        : fetch(BACKEND_URL + "/api/admin/me", { credentials: "include" }).then(r => r.ok).catch(() => false);

    Promise.all([
        fetch(BACKEND_URL + "/api/products").then(r => r.ok ? r.json() : []).catch(() => []),
        fetch(BACKEND_URL + "/api/settings/payment").then(r => r.ok ? r.json() : { cod: true, upi: true }).catch(() => ({ cod: true, upi: true })),
        adminSessionPromise
    ]).then(([products, settings, isAdminStaff]) => {
        window._isAdminStaffSession = !!isAdminStaff;
        if (window._isAdminStaffSession) {
            const remarkSec = document.getElementById('co-staff-remark-section');
            if (remarkSec) remarkSec.style.display = 'block';
        }
        const productMap = {};
        products.forEach(p => {
            productMap[p.name] = p.image_url || 'havoc_logo.png';
        });
        // Update images if available
        cart.forEach((item, index) => {
            const imgEl = document.getElementById(`co-item-img-${index}`);
            if (imgEl && productMap[item.itemName]) {
                imgEl.src = productMap[item.itemName];
            }
        });

        // Update payment options visibility
        const paymentOptions = document.querySelectorAll('.payment-option');
        let firstAvail = null;
        paymentOptions.forEach(opt => {
            const m = opt.getAttribute('data-method');

            // If opened in Desk Pass mode or logged-in Admin/Staff session, STRICTLY force COD and hide Online
            if (window._isDeskPassMode || window._isAdminStaffSession) {
                if (m === 'cod') {
                    opt.style.display = 'flex';
                    opt.classList.add('selected');
                    selectedPaymentMethod = 'cod';
                    firstAvail = opt;
                } else {
                    opt.style.display = 'none';
                    opt.classList.remove('selected');
                }
                return;
            }

            const isEnabled = m === 'icici' ? (settings.upi !== false) : (settings[m] !== false);
            if (!isEnabled) {
                opt.style.display = 'none';
                opt.classList.remove('selected');
            } else {
                opt.style.display = 'flex';
                if (!firstAvail) firstAvail = opt;
            }
        });
        const currentlySelected = document.querySelector('.payment-option.selected');
        if (!currentlySelected && firstAvail) {
            firstAvail.click();
        }
    });

    const applyBtn = document.getElementById("apply-discount-btn");
    const codeInput = document.getElementById("co-discount-code");
    const msgEl = document.getElementById("discount-message");
    const discountRow = document.getElementById("discount-row");
    const discountAmtEl = document.getElementById("co-discount-amount");

    applyBtn?.addEventListener("click", async () => {
        const code = codeInput.value.trim().toUpperCase();
        if (!code) return;

        try {
            const res = await fetch(`${BACKEND_URL}/api/coupons`);
            const coupons = await res.json();
            
            const coupon = coupons.find(c => c.code === code);

            if (coupon) {
                // Check if this is the exclusive Pilot Offer coupon (e.g. HAVOCPILOT / PILOT100)
                const isPilotCoupon = (code === 'HAVOCPILOT' || code === 'PILOT100');
                const pilotHoldTxnId = localStorage.getItem("havoc_pilot_hold_txn_id");
                const hasPilotCartItem = cart.some(i => i.isPilotBooking);

                if (isPilotCoupon && (!pilotHoldTxnId || !hasPilotCartItem)) {
                    msgEl.textContent = "This coupon is exclusively for verified pilots. Please upload your Pilot Admit Card on the Pilot Booking page to access this offer.";
                    msgEl.className = "discount-message error";
                    return;
                }

                // 1. Verify allowed simulators
                let allowedSims = null;
                if (coupon.allowed_simulators) {
                    try {
                        allowedSims = typeof coupon.allowed_simulators === 'string' ? JSON.parse(coupon.allowed_simulators) : coupon.allowed_simulators;
                    } catch(e) {
                        allowedSims = [coupon.allowed_simulators];
                    }
                }
                if (Array.isArray(allowedSims) && allowedSims.length > 0) {
                    allowedSims = allowedSims.filter(s => s && s !== 'ALL');
                    if (allowedSims.length === 0) allowedSims = null;
                } else {
                    allowedSims = null;
                }

                // Filter cart items eligible for this coupon
                const matchingItems = allowedSims ? cart.filter(item => allowedSims.includes(item.itemName)) : [...cart];
                if (allowedSims && matchingItems.length === 0) {
                    msgEl.textContent = `This coupon is only valid for: ${allowedSims.join(', ')}`;
                    msgEl.className = "discount-message error";
                    return;
                }

                // 2. Handle max sessions restriction (skip cap for verified Pilot Bookings which enforce their own 12-session quota)
                const isPilotCart = cart.some(i => i.isPilotBooking) || window.location.search.includes('pilot=true');
                const maxSessions = (!isPilotCart && coupon.max_sessions) ? parseInt(coupon.max_sessions) : null;
                let eligibleItems = matchingItems;
                let isSessionCapped = false;
                if (maxSessions && maxSessions > 0 && eligibleItems.length > maxSessions) {
                    eligibleItems = eligibleItems.slice(0, maxSessions);
                    isSessionCapped = true;
                }

                // Calculate eligible subtotal
                const eligibleTotal = eligibleItems.reduce((acc, item) => {
                    const priceVal = parseFloat((item.itemPrice || "0").replace(/[^\d.]/g, ""));
                    const instFee = item.instructorFee ? parseFloat(item.instructorFee) : 0;
                    return acc + (isNaN(priceVal) ? 0 : priceVal) + instFee;
                }, 0);

                if (coupon.type === 'percent') {
                    appliedDiscount = (eligibleTotal * coupon.value) / 100;
                } else if (coupon.type === 'flat') {
                    appliedDiscount = coupon.value;
                }

                if (appliedDiscount > eligibleTotal) appliedDiscount = eligibleTotal;
                if (appliedDiscount > originalPrice) appliedDiscount = originalPrice;
                finalAmount = originalPrice - appliedDiscount;
                
                // Update UI
                const sessionNote = isSessionCapped ? ` (Max ${maxSessions} session${maxSessions > 1 ? 's' : ''})` : '';
                msgEl.textContent = `Coupon applied! You saved ₹${appliedDiscount.toFixed(2)}${sessionNote}`;
                msgEl.className = "discount-message success";
                discountRow.style.display = "flex";
                discountAmtEl.textContent = `-₹${appliedDiscount.toFixed(2)}`;
                
                updatePricing();
                
                codeInput.disabled = true;
                applyBtn.disabled = true;
                applyBtn.innerText = "Applied";
            } else {
                msgEl.textContent = "Invalid or expired discount code";
                msgEl.className = "discount-message error";
            }
        } catch(err) {
            console.error("Error fetching coupons:", err);
            msgEl.textContent = "Error verifying coupon";
            msgEl.className = "discount-message error";
        }
    });

    // ---- 1.6 Payment Option Selection ----
    const paymentOptions = document.querySelectorAll('.payment-option');
    let firstAvailable = null;
    paymentOptions.forEach(option => {
        option.addEventListener("click", () => {
            if (window._isDeskPassMode && option.getAttribute("data-method") !== 'cod') {
                return; // Do not allow selecting online when in desk pass mode
            }
            document.querySelectorAll(".payment-option").forEach(opt => opt.classList.remove("selected"));
            option.classList.add("selected");
            selectedPaymentMethod = option.getAttribute("data-method");
            updatePricing();
        });
    });

    // Auto-select first option
    if (window._isDeskPassMode) {
        const codOption = document.querySelector('.payment-option[data-method="cod"]');
        if (codOption) codOption.click();
    } else {
        const defaultSelected = document.querySelector('.payment-option.selected') || paymentOptions[0];
        if (defaultSelected) {
            defaultSelected.click();
        }
    }

    // ---- 2. PAY NOW button ----
    const payBtn = document.getElementById("payNowBtn");

    payBtn?.addEventListener("click", async () => {
        const name  = document.getElementById("co-name")?.value.trim();
        const email = document.getElementById("co-email")?.value.trim();
        const countryCode = document.getElementById("co-country-code")?.value.trim() || '+91';
        const rawPhone = document.getElementById('co-phone')?.value.trim();
        const cleanPhone = (rawPhone || '').replace(/\D/g, '');
        const phoneConf = getSelectedCountryConfig();
        if (!cleanPhone || cleanPhone.length !== phoneConf.max || !phoneConf.pattern.test(cleanPhone)) {
            alert('Please enter a valid ' + (document.getElementById('co-country-code')?.value || '+91') + ' mobile number (' + phoneConf.desc + ').');
            document.getElementById('co-phone')?.focus();
            return;
        }
        const phone = rawPhone ? `${countryCode} ${rawPhone}` : '';

        const termsCheckbox = document.getElementById("co-terms-checkbox");
        if (!name || !email || !phone) {
            alert("Please fill in all required fields before proceeding.");
            return;
        }

        if (!termsCheckbox || !termsCheckbox.checked) {
            alert("Please agree to the Terms & Conditions and Refund & Cancellation Policy before proceeding.");
            return;
        }

        const whatsappConsentCheckbox = document.getElementById("co-whatsapp-promo");
        const whatsappConsent = !!(whatsappConsentCheckbox && whatsappConsentCheckbox.checked);

        const amount = parseFloat(finalAmount.toFixed(2));

        payBtn.disabled         = true;
        payBtnLabelEl.innerText = "Processing...";

        try {
            // Save booking details to localStorage for the success page (pending status)
            const bookingDetails = {
                name, email, phone,
                whatsapp_consent: whatsappConsent,
                items: cart, // save the entire array
                price: `₹${amount.toFixed(2)}`,
                status: 'pending'
            };
            localStorage.setItem("havoc_recent_booking", JSON.stringify(bookingDetails));

            const booking_data = cart.map(item => ({
                item_name: item.itemName,
                date: item.dateLabel,
                time: item.slot,
                instructor_id: item.instructor ? item.instructor.id : null,
                instructor_fee: item.instructorFee || 0,
                base_price: parseFloat(String(item.itemPrice).replace(/[^\d.]/g, '')) || 0,
                players: item.players || 1,
                player_two_name: item.playerTwoName || ''
            }));

            const appliedCode = (codeInput?.value?.trim()?.toUpperCase() && appliedDiscount > 0) ? codeInput.value.trim().toUpperCase() : null;

            // Pilot Simulator ₹0 Checkout Confirmation
            const pilotHoldTxnId = localStorage.getItem("havoc_pilot_hold_txn_id");
            if (pilotHoldTxnId && cart.some(i => i.isPilotBooking) && amount <= 0) {
                bookingDetails.status = 'confirmed';
                bookingDetails.paymentMethod = 'pilot_promo';
                if (appliedCode) bookingDetails.applied_coupon = appliedCode;
                localStorage.setItem("havoc_recent_booking", JSON.stringify(bookingDetails));

                const pilotRes = await fetch(BACKEND_URL + "/api/pilot/checkout-confirm", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        hold_txn_id: pilotHoldTxnId,
                        coupon_code: appliedCode,
                        customer_details: { name, email, phone, whatsapp_consent: whatsappConsent },
                        booking_data
                    })
                });

                if (!pilotRes.ok) {
                    const pErrData = await pilotRes.json();
                    throw new Error(pErrData.error || "Failed to confirm pilot booking");
                }

                const pilotData = await pilotRes.json();
                if (pilotData.success) {
                    bookingDetails.orderId = pilotData.order_id;
                    localStorage.setItem("havoc_recent_booking", JSON.stringify(bookingDetails));
                    localStorage.removeItem("havoc_pilot_hold_txn_id");
                    localStorage.removeItem("havoc_cart");
                }

                window.location.href = `/success?order_id=${pilotData.order_id || ''}`;
                return;
            }

            if (selectedPaymentMethod === 'cod' || Number(amount) <= 0) {
                // COD Flow
                bookingDetails.status = 'confirmed';
                bookingDetails.paymentMethod = 'cod';
                if (appliedCode) bookingDetails.applied_coupon = appliedCode;
                localStorage.setItem("havoc_recent_booking", JSON.stringify(bookingDetails));

                const orderRes = await fetch(BACKEND_URL + "/api/bookings/cod", {
                    method:  "POST",
                    headers: { "Content-Type": "application/json" },
                    body:    JSON.stringify({ 
                        amount, 
                        customer_details: { name, email, phone, whatsapp_consent: whatsappConsent },
                        booking_data,
                        desk_pass_token: window._deskPassToken || null,
                        applied_coupon: appliedCode,
                        is_free_coupon: (Number(amount) <= 0 && !!appliedCode),
                        staff_remark: (document.getElementById('co-staff-remark')?.value || '').trim()
                    })
                });

                if (!orderRes.ok) {
                    const errData = await orderRes.json();
                    throw new Error(errData.error || "Failed to create booking");
                }

                const orderData = await orderRes.json();
                if (orderData.success) {
                    bookingDetails.orderId = orderData.order_id;
                    localStorage.setItem("havoc_recent_booking", JSON.stringify(bookingDetails));
                }

                // Increment coupon usage count if a code was applied
                if (appliedCode && appliedDiscount > 0) {
                    await fetch(BACKEND_URL + '/api/coupons/use', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ code: appliedCode })
                    }).catch(() => {});
                }

                // Redirect to success immediately
                window.location.href = `/success?order_id=${orderData.order_id || ''}`;

            } else {
                // ICICI Flow
                const orderRes = await fetch(BACKEND_URL + "/api/payment/icici/initiate", {
                    method:  "POST",
                    headers: { "Content-Type": "application/json" },
                    body:    JSON.stringify({ 
                        amount, 
                        customer_details: { name, email, phone, whatsapp_consent: whatsappConsent },
                        booking_data,
                        applied_coupon: appliedCode
                    })
                });

                if (!orderRes.ok) {
                    const errData = await orderRes.json();
                    throw new Error(errData.error || "Failed to initiate payment gateway");
                }
                
                const data = await orderRes.json();
                if (data.redirectURI && data.tranCtx) {
                    payBtnLabelEl.innerText = "Redirecting to Secure Gateway...";
                    // Redirect to ICICI Gateway
                    window.location.href = `${data.redirectURI}?tranCtx=${data.tranCtx}`;
                } else {
                    throw new Error("Invalid response from payment gateway");
                }
            }

        } catch (err) {
            console.error("Payment error:", err);
            const msg = err.message && !err.message.includes("Failed to fetch")
                ? err.message
                : "Could not connect to payment server. Please check your internet connection and try again.";
            alert(msg);
            payBtn.disabled         = false;
            updatePricing();
        }
    });
});
