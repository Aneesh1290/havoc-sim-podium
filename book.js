document.addEventListener("DOMContentLoaded", () => {
    if (window.location.search.includes('cart=open')) {
        setTimeout(() => {
            const drawer = document.getElementById('cartDrawer');
            if (drawer) drawer.classList.add('open');
        }, 250);
    }

    // Preserve desk_pass token if customer arrived from staff WhatsApp pass
    const urlParams = new URLSearchParams(window.location.search);
    const deskPass = urlParams.get('desk_pass');
    if (deskPass) {
        localStorage.setItem('havoc_active_desk_pass', deskPass);
    }

    // =============================================
    // Mobile Menu
    // =============================================
    const hamburger = document.querySelector(".hamburger-menu");
    const navLinks  = document.querySelector(".nav-links");
    if (hamburger) {
        hamburger.addEventListener("click", () => {
            hamburger.classList.toggle("active");
            navLinks.classList.toggle("active");
        });
    }

    // =============================================
    // Dynamic Month Generation
    // =============================================
    const monthNames = ["January","February","March","April","May","June","July","August","September","October","November","December"];
    const today      = new Date();
    today.setHours(0,0,0,0);

    const dynamicMonthSelector = document.getElementById("dynamicMonthSelector");
    const dynamicMonthSidebar  = document.getElementById("dynamicMonthSidebar");
    let monthBtns    = [];
    let monthFilters = [];

    // Which month is currently active (for date generation in the modal)
    let activeMonthIdx  = today.getMonth();
    let activeMonthYear = today.getFullYear();

    if (dynamicMonthSelector && dynamicMonthSidebar) {
        const currentDay      = today.getDate();
        const currentMonthIdx = today.getMonth();
        const currentYear     = today.getFullYear();

        let monthsToShow = [];
        monthsToShow.push({ name: monthNames[currentMonthIdx], year: currentYear, val: monthNames[currentMonthIdx].toLowerCase(), idx: currentMonthIdx });

        if (currentDay >= 15) {
            let nextIdx  = (currentMonthIdx + 1) % 12;
            let nextYear = currentMonthIdx + 1 > 11 ? currentYear + 1 : currentYear;
            monthsToShow.push({ name: monthNames[nextIdx], year: nextYear, val: monthNames[nextIdx].toLowerCase(), idx: nextIdx });
        }

        let selectorHTML = "";
        let sidebarHTML  = "";

        monthsToShow.forEach((m, i) => {
            const isActive = i === 0 ? "active" : "";
            selectorHTML += `
                <div class="month-card-btn" data-month="${m.val}" data-year="${m.year}" data-idx="${m.idx}">
                    <div class="mc-content">
                        <h2>${m.name.toUpperCase()}</h2>
                        <span class="mc-year">${m.year}</span>
                        <div class="mc-explore">EXPLORE SIMS &rarr;</div>
                    </div>
                </div>`;
            sidebarHTML += `<li><a href="#" class="month-filter ${isActive}" data-target="${m.val}" data-year="${m.year}" data-idx="${m.idx}">${m.name} ${m.year}</a></li>`;
        });

        dynamicMonthSelector.innerHTML = selectorHTML;
        dynamicMonthSidebar.innerHTML  = sidebarHTML;

        monthBtns    = document.querySelectorAll(".month-card-btn");
        monthFilters = document.querySelectorAll(".month-filter");
    }

    // =============================================
    // View Toggling
    // =============================================
    const monthView       = document.getElementById("monthView");
    const productView     = document.getElementById("productView");
    const currentMonthText = document.getElementById("currentMonthText");
    const productTitles   = document.querySelectorAll(".product-info h4");

    const setMonth = (monthStr, yearStr, monthIdx) => {
        activeMonthIdx  = parseInt(monthIdx, 10);
        activeMonthYear = parseInt(yearStr, 10);

        const titleCase = monthStr.charAt(0).toUpperCase() + monthStr.slice(1) + " " + yearStr;
        const shortMonth = titleCase.substring(0, 3);

        if (currentMonthText) currentMonthText.innerText = titleCase;

        monthFilters.forEach(f => {
            f.classList.remove("active");
            if (f.getAttribute("data-target") === monthStr) f.classList.add("active");
        });



        if (monthView && productView) {
            monthView.classList.remove("active");
            productView.classList.add("active");
        }
    };

    monthBtns.forEach(btn => {
        btn.addEventListener("click", () => {
            setMonth(btn.getAttribute("data-month"), btn.getAttribute("data-year"), btn.getAttribute("data-idx"));
        });
    });

    monthFilters.forEach(link => {
        link.addEventListener("click", (e) => {
            e.preventDefault();
            setMonth(link.getAttribute("data-target"), link.getAttribute("data-year"), link.getAttribute("data-idx"));
        });
    });

    // =============================================
    // Date & Slot Picker Modal
    // =============================================
    const slotModal      = document.getElementById("slotModal");
    const slotModalClose = document.getElementById("slotModalClose");
    const datePillsEl    = document.getElementById("datePills");
    const timePillsEl    = document.getElementById("timePills");
    const slotSummaryEl  = document.getElementById("slotSummary");
    const confirmBtn     = document.getElementById("confirmAddToCart");

    let TIME_SLOTS = [];

    // State for the modal
    let pendingProduct = null;  // { name, price, imgSrc }
    let selectedDate   = null;
    let selectedSlot   = null;
    let selectedInstructor = null;
    let selectedPlayerCount = 1;
    let playerTwoName = "";

    let globalBlockedSlots = [];
    const fetchBlockedSlots = async () => {
        try {
            const res = await fetch('/api/blocked-dates');
            if (res.ok) {
                globalBlockedSlots = await res.json();
            }
        } catch(e) {
            console.warn('Could not fetch blocked slots:', e);
        }
    };
    fetchBlockedSlots();

    // Build date pills for the active month
    const buildDatePills = () => {
        if (!datePillsEl) return;
        datePillsEl.innerHTML = "";
        const year  = activeMonthYear;
        const month = activeMonthIdx;
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        
        let customOpts = [];
        try {
            if (pendingProduct && pendingProduct.options) {
                customOpts = typeof pendingProduct.options === 'string' ? JSON.parse(pendingProduct.options) : pendingProduct.options;
                if (!Array.isArray(customOpts)) customOpts = [];
            }
        } catch(e) {}
        
        // "Select Date" choices = the enabled/open days (whitelist). All others = closed.
        const dateOption = customOpts.find(o => o.name && o.name.toLowerCase().includes("date"));
        const enabledDays = (dateOption && dateOption.choices && dateOption.choices.length > 0)
            ? new Set(dateOption.choices)
            : null; // null = no restriction (use default calendar logic)

        // Track which months have ANY saved data, so brand-new months default to OPEN
        const savedMonths = new Set();
        if (dateOption && dateOption.choices) {
            dateOption.choices.forEach(c => {
                const m = c.match(/^(\w+)/);
                if (m) savedMonths.add(m[1]);
            });
        }

        const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

        for (let d = 1; d <= daysInMonth; d++) {
            const dateObj  = new Date(year, month, d);
            let isPast   = dateObj < today;
            let isMonday = dateObj.getDay() === 1;
            const dayName  = dayNames[dateObj.getDay()];
            const label    = `${monthNames[month].substring(0,3)} ${d} (${dayName})`;
            
            // Build the "September 05 (Fri)" style string for whitelist lookup (new format)
            // Also support old format "September 05" for backward compat
            const fullMonthLabel = `${monthNames[month]} ${String(d).padStart(2,'0')} (${dayName})`;
            const fullMonthLabelOld = `${monthNames[month]} ${String(d).padStart(2,'0')}`;
            const thisMonthName = monthNames[month]; // e.g. "October"
            
            let isForceClosed = false;
            
            if (enabledDays !== null) {
                // If this month was NEVER saved (brand-new month), treat it as open by default
                const monthWasSaved = savedMonths.has(thisMonthName);
                if (monthWasSaved) {
                    // Month is known — use whitelist strictly
                    const isEnabled = enabledDays.has(fullMonthLabel) || enabledDays.has(fullMonthLabelOld);
                    if (!isEnabled) {
                        isForceClosed = true;
                    } else {
                        isMonday = false; // If explicitly enabled, override Monday rule
                    }
                }
                // else: month not in saved data → leave isForceClosed = false (open by default)
            }
            // If no custom dates saved, fall back to: close Mondays only
            
            // Check if entire date is locked/blocked in blocked_slots (Entire Day Close)
            const prodName = pendingProduct ? (pendingProduct.name || '') : '';
            const isEntireDayBlocked = (globalBlockedSlots || []).some(bs => {
                if (bs.time_slot !== 'ALL_DAY') return false;
                const matchesSim = (bs.simulator_name === 'ALL' || (prodName && bs.simulator_name.toLowerCase() === prodName.toLowerCase()));
                if (!matchesSim) return false;
                const bDate = (bs.booking_date || '').trim();
                return (bDate === label || bDate === fullMonthLabel || bDate === fullMonthLabelOld || bDate === 'ALL');
            });
            if (isEntireDayBlocked) {
                isForceClosed = true;
            }

            const pill = document.createElement("button");
            const isDisabled = isPast || isMonday || isForceClosed;
            pill.className = "pill" + (isDisabled ? " pill-disabled" : "");
            
            if ((isMonday || isForceClosed) && !isPast) {
                pill.textContent = `${label} - Closed`;
            } else {
                pill.textContent = label;
            }
            
            pill.dataset.date = `${year}-${String(month+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
            pill.dataset.label = label;
            
            if (!isDisabled) {
                pill.addEventListener("click", () => selectDate(pill));
            }
            datePillsEl.appendChild(pill);
        }
    };

    // Build time slot pills
    const buildTimePills = async (selectedDateStr) => {
        if (!timePillsEl) return;
        timePillsEl.innerHTML = "";

        const now         = new Date();
        const localDateStr = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
        const isToday     = selectedDateStr === localDateStr;
        const currentHour = now.getHours();
        const currentMin  = now.getMinutes();
        
        let customOpts = [];
        try {
            if (pendingProduct && pendingProduct.options) {
                customOpts = typeof pendingProduct.options === 'string' ? JSON.parse(pendingProduct.options) : pendingProduct.options;
            }
        } catch(e) {}
        
        let availableSlots = [...TIME_SLOTS];
        const timeOption = customOpts.find(o => o.name && o.name.toLowerCase().includes("time"));
        if (timeOption && timeOption.choices && timeOption.choices.length > 0) {
            availableSlots = timeOption.choices;
        }

        // Helper: parse "11AM" -> 11, "11:30AM" -> 11.5, "3:30PM" -> 15.5 etc.
        const parseSlotStart = (slotStr) => {
            const start = slotStr.split("-")[0];
            const isPM  = start.includes("PM");
            const [hRaw, mRaw] = start.replace("AM","").replace("PM","").split(":");
            let hour = parseInt(hRaw, 10);
            const min = mRaw ? parseInt(mRaw, 10) : 0;
            if (isPM && hour !== 12) hour += 12;
            if (!isPM && hour === 12) hour = 0;
            return hour + min / 60;
        };

        // Fetch booked slots
        let bookedSlots = [];
        try {
            timePillsEl.innerHTML = "<span style='color:#555;font-size:0.82rem;'>Checking availability...</span>";
            let url = `/api/availability/${encodeURIComponent(selectedDate.label)}`;
            if (pendingProduct && pendingProduct.name) {
                url += `?item=${encodeURIComponent(pendingProduct.name)}`;
            }
            const res = await fetch(url);
            const data = await res.json();
            if (data.bookedSlots) bookedSlots = data.bookedSlots;
        } catch (e) {
            console.error("Error fetching availability", e);
        }
        timePillsEl.innerHTML = "";

        const exceptionsOpt = customOpts.find(o => o.name === "Exceptions");
        const slotExceptions = (exceptionsOpt && exceptionsOpt.choices) ? exceptionsOpt.choices : [];
        
        const dateParts = selectedDateStr.split('-');
        const dObj = new Date(dateParts[0], parseInt(dateParts[1])-1, dateParts[2]);
        const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
        const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        const fullDateLabel = `${monthNames[dObj.getMonth()]} ${String(dObj.getDate()).padStart(2,'0')} (${dayNames[dObj.getDay()]})`;

        // Helper: normalize time slot for insensitive comparison
        const normalizeTimeSlot = (slotStr) => {
            if (!slotStr) return "";
            let clean = String(slotStr).toLowerCase().replace(/\s+/g, "");
            clean = clean.replace(/0(\d):/g, "$1:");
            clean = clean.replace(/:00([ap]m)/g, "$1");
            return clean;
        };

        const normalizedBookedSlots = bookedSlots.map(s => normalizeTimeSlot(s));
        const isDayBlocked = bookedSlots.includes('ALL_DAY');

        availableSlots.forEach(slot => {
            let isPast = false;
            if (isToday) {
                const slotHour = parseSlotStart(slot);
                const nowDecimal = currentHour + currentMin / 60;
                if (slotHour <= nowDecimal) isPast = true;
            }

            // Check if slot is already booked, entire day is blocked, or is an exception using normalized matching
            const normSlot = normalizeTimeSlot(slot);
            let isBooked = isDayBlocked || bookedSlots.includes(slot) || normalizedBookedSlots.includes(normSlot);
            if (!isBooked && slotExceptions.some(ex => {
                const parts = ex.split('|');
                if (parts.length === 2) {
                    return (parts[0] === fullDateLabel || parts[0] === selectedDate.label) && normalizeTimeSlot(parts[1]) === normSlot;
                }
                return false;
            })) {
                isBooked = true; // Treat exception as booked
            }

            const pill = document.createElement("button");
            pill.className = "pill" + (isPast || isBooked ? " pill-disabled" : "");
            pill.textContent = slot;
            
            if (isBooked) {
                pill.title = "Already booked";
            } else if (!isPast) {
                pill.addEventListener("click", () => selectSlot(pill));
            }
            
            timePillsEl.appendChild(pill);
        });
    };


    const selectDate = async (pill) => {
        datePillsEl.querySelectorAll(".pill").forEach(p => p.classList.remove("selected"));
        pill.classList.add("selected");
        selectedDate = { iso: pill.dataset.date, label: pill.dataset.label };
        await buildTimePills(pill.dataset.date);
        selectedSlot = null;
        updateSummary();
    };

    const selectSlot = (pill) => {
        timePillsEl.querySelectorAll(".pill").forEach(p => p.classList.remove("selected"));
        pill.classList.add("selected");
        selectedSlot = pill.textContent;
        updateSummary();
    };

    const selectInstructor = (pill, instructor, container) => {
        if (pill.classList.contains("selected")) {
            // deselect
            pill.classList.remove("selected");
            selectedInstructor = null;
        } else {
            container.querySelectorAll(".instructor-pill").forEach(p => p.classList.remove("selected"));
            pill.classList.add("selected");
            selectedInstructor = instructor;
        }
    };

    const updateSummary = () => {
        if (selectedDate && selectedSlot) {
            let text = `${selectedDate.label}  •  ${selectedSlot}`;
            slotSummaryEl.textContent = text;
            slotSummaryEl.classList.add("has-selection");
            confirmBtn.disabled = false;
        } else if (selectedDate) {
            slotSummaryEl.textContent = `${selectedDate.label}  •  Pick a time slot`;
            slotSummaryEl.classList.remove("has-selection");
            confirmBtn.disabled = true;
        } else {
            slotSummaryEl.textContent = "Select a date and time slot to continue";
            slotSummaryEl.classList.remove("has-selection");
            confirmBtn.disabled = true;
        }
    };

    const formatSpecsHtml = (text) => {
        if (!text) return '';
        const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
        let html = '';
        let inList = false;

        lines.forEach(line => {
            if (line.startsWith('- ') || line.startsWith('* ')) {
                if (!inList) {
                    html += '<ul style="margin: 0.3rem 0 0.8rem 1.2rem; padding: 0;">';
                    inList = true;
                }
                const itemText = line.replace(/^[-*]\s*/, '');
                const colonIdx = itemText.indexOf(':');
                if (colonIdx > 0 && colonIdx < 30) {
                    const label = itemText.substring(0, colonIdx);
                    const val = itemText.substring(colonIdx + 1);
                    html += `<li style="margin-bottom:0.3rem;"><strong style="color:#fff;">${label}:</strong>${val}</li>`;
                } else {
                    html += `<li style="margin-bottom:0.3rem;">${itemText}</li>`;
                }
            } else {
                if (inList) {
                    html += '</ul>';
                    inList = false;
                }
                if (line.length < 40 && !line.endsWith('.')) {
                    html += `<h4 style="color:var(--accent-gold, #e5b869); font-size:0.95rem; margin:1rem 0 0.4rem 0; font-weight:700;">${line}</h4>`;
                } else {
                    html += `<p style="margin-bottom:0.6rem;">${line}</p>`;
                }
            }
        });
        if (inList) html += '</ul>';
        return html;
    };

    const openModal = async (product) => {
        pendingProduct = product;
        selectedDate   = null;
        selectedSlot   = null;
        selectedInstructor = null;
        selectedPlayerCount = 1;
        playerTwoName = "";

        // Reset player UI
        const playerCountSec = document.getElementById("playerCountSection");
        const playerBtn1 = document.getElementById("playerBtn1");
        const playerBtn2 = document.getElementById("playerBtn2");
        const playerPriceLabel1 = document.getElementById("playerPriceLabel1");
        const playerPriceLabel2 = document.getElementById("playerPriceLabel2");
        const playerTwoNameBox = document.getElementById("playerTwoNameBox");
        const playerTwoNameInput = document.getElementById("playerTwoNameInput");

        if (playerTwoNameInput) playerTwoNameInput.value = "";

        const singlePrice = typeof product.rawPrice === 'number' ? product.rawPrice : parseFloat(String(product.price).replace(/[^\d.]/g, ''));
        const twoPrice = product.twoPlayerPrice;

        if (twoPrice && twoPrice > 0 && playerCountSec) {
            playerCountSec.style.display = "block";
            if (playerPriceLabel1) playerPriceLabel1.textContent = `₹${singlePrice.toFixed(2)}`;
            if (playerPriceLabel2) playerPriceLabel2.textContent = `₹${twoPrice.toFixed(2)}`;

            const setPlayerCount = (count) => {
                selectedPlayerCount = count;
                if (count === 1) {
                    playerBtn1?.classList.add("active");
                    playerBtn2?.classList.remove("active");
                    if (playerBtn1) {
                        playerBtn1.style.border = "2px solid var(--accent-red, #e11d24)";
                        playerBtn1.style.background = "rgba(225,29,36,0.06)";
                    }
                    if (playerBtn2) {
                        playerBtn2.style.border = "1.5px solid #e2e8f0";
                        playerBtn2.style.background = "#f8fafc";
                    }
                    if (playerTwoNameBox) playerTwoNameBox.style.display = "none";
                    document.getElementById("modalProductPrice").innerText = `₹${singlePrice.toFixed(2)}`;
                    pendingProduct.activePrice = singlePrice;
                } else {
                    playerBtn2?.classList.add("active");
                    playerBtn1?.classList.remove("active");
                    if (playerBtn2) {
                        playerBtn2.style.border = "2px solid var(--accent-red, #e11d24)";
                        playerBtn2.style.background = "rgba(225,29,36,0.06)";
                    }
                    if (playerBtn1) {
                        playerBtn1.style.border = "1.5px solid #e2e8f0";
                        playerBtn1.style.background = "#f8fafc";
                    }
                    if (playerTwoNameBox) playerTwoNameBox.style.display = "block";
                    document.getElementById("modalProductPrice").innerText = `₹${twoPrice.toFixed(2)}`;
                    pendingProduct.activePrice = twoPrice;
                }
            };

            setPlayerCount(1);
            if (playerBtn1) playerBtn1.onclick = () => setPlayerCount(1);
            if (playerBtn2) playerBtn2.onclick = () => setPlayerCount(2);
        } else {
            if (playerCountSec) playerCountSec.style.display = "none";
            document.getElementById("modalProductPrice").innerText = product.price;
            pendingProduct.activePrice = singlePrice;
        }

        document.getElementById("modalProductName").innerText  = product.name;
        document.getElementById("modalProductImg").src         = product.imgSrc;

        // Specs toggle handling
        const specsBtn = document.getElementById("modalSpecsToggleBtn");
        const specsSection = document.getElementById("modalSpecsSection");
        if (specsBtn && specsSection) {
            if (product.description && product.description.trim().length > 0) {
                specsBtn.style.display = "inline-block";
                specsBtn.innerText = "View Specs ▾";
                specsSection.innerHTML = formatSpecsHtml(product.description);
                specsSection.style.display = "none";
                specsBtn.onclick = () => {
                    if (specsSection.style.display === "none") {
                        specsSection.style.display = "block";
                        specsBtn.innerText = "Hide Specs ▴";
                    } else {
                        specsSection.style.display = "none";
                        specsBtn.innerText = "View Specs ▾";
                    }
                };
            } else {
                specsBtn.style.display = "none";
                specsSection.style.display = "none";
            }
        }

        // Multi-angle thumbnail gallery strip
        let galleryImages = [];
        try {
            if (product.images_json) {
                galleryImages = typeof product.images_json === 'string' ? JSON.parse(product.images_json) : product.images_json;
            }
        } catch(e) {}
        if (!Array.isArray(galleryImages) || galleryImages.length === 0) {
            if (product.imgSrc) galleryImages = [product.imgSrc];
        }

        const thumbStrip = document.getElementById("modalThumbnailsStrip");
        if (thumbStrip) {
            if (galleryImages.length > 1) {
                thumbStrip.style.display = "flex";
                thumbStrip.innerHTML = galleryImages.map((src, idx) => `
                    <img src="${src}" alt="Angle ${idx + 1}" style="width:44px; height:44px; object-fit:cover; border-radius:6px; cursor:pointer; border:2px solid ${idx === 0 ? 'var(--accent-red, #e11d24)' : '#e2e8f0'}; transition:border-color 0.2s;" data-idx="${idx}">
                `).join('');

                const thumbs = thumbStrip.querySelectorAll("img");
                thumbs.forEach(t => {
                    t.addEventListener("click", () => {
                        const idx = parseInt(t.getAttribute("data-idx"), 10);
                        document.getElementById("modalProductImg").src = galleryImages[idx];
                        thumbs.forEach(other => other.style.borderColor = "#e2e8f0");
                        t.style.borderColor = "var(--accent-red, #e11d24)";
                    });
                });
            } else {
                thumbStrip.style.display = "none";
                thumbStrip.innerHTML = "";
            }
        }

        await fetchBlockedSlots();
        buildDatePills();
        if (timePillsEl) timePillsEl.innerHTML = "<span style='color:#555;font-size:0.82rem;'>Select a date first</span>";
        updateSummary();

        slotModal.classList.add("open");
        document.body.style.overflow = "hidden";
    };

    const closeModal = () => {
        slotModal.classList.remove("open");
        document.body.style.overflow = "";
        const specsSection = document.getElementById("modalSpecsSection");
        const specsBtn = document.getElementById("modalSpecsToggleBtn");
        if (specsSection) specsSection.style.display = "none";
        if (specsBtn) specsBtn.innerText = "View Specs ▾";
        const thumbStrip = document.getElementById("modalThumbnailsStrip");
        if (thumbStrip) {
            thumbStrip.style.display = "none";
            thumbStrip.innerHTML = "";
        }
        const playerCountSec = document.getElementById("playerCountSection");
        if (playerCountSec) playerCountSec.style.display = "none";
    };

    slotModalClose?.addEventListener("click", closeModal);
    slotModal?.addEventListener("click", (e) => { if (e.target === slotModal) closeModal(); });

    // =============================================
    // Cart Logic
    // =============================================
    const cartDrawer   = document.getElementById("cartDrawer");
    const closeCartBtn = document.querySelector(".close-cart");
    const cartTotal     = document.getElementById("cartTotal");
    const cartCount     = document.getElementById("cartCount");
    const navCartBtn    = document.getElementById("navCartBtn");
    const navCartCount  = document.getElementById("navCartCount");
    const mobileCartCount = document.getElementById("mobileCartCount");
    const cartItemsContainer = document.getElementById("cartItemsContainer");
    
    // Initialize cart state
    let cart = [];
    try {
        cart = JSON.parse(localStorage.getItem("havoc_cart")) || [];
        if (!Array.isArray(cart)) {
            // Migration from old single-item cart to array
            if (cart.itemName) cart = [cart];
            else cart = [];
        }
        // Sanitize: only remove huge base64 images to prevent QuotaExceededError
        let modified = false;
        cart.forEach(item => {
            if (item.itemImage && typeof item.itemImage === 'string' && item.itemImage.startsWith('data:')) {
                delete item.itemImage;
                modified = true;
            }
        });
        if (modified) localStorage.setItem("havoc_cart", JSON.stringify(cart));
    } catch(e) {
        cart = [];
    }

    // Function to render cart
    const renderCart = () => {
        if (!cartItemsContainer) return;
        
        cartItemsContainer.innerHTML = "";
        let total = 0;
        
        if (cart.length === 0) {
            cartItemsContainer.innerHTML = "<p style='color:#888; text-align:center; padding: 2rem 0;'>Your cart is empty</p>";
        }
        
        cart.forEach((item, index) => {
            const priceVal = parseFloat((item.itemPrice || "0").replace(/[^0-9.]/g, ""));
            const instFee = item.instructorFee ? parseFloat(item.instructorFee) : 0;
            const itemTotal = (isNaN(priceVal) ? 0 : priceVal) + instFee;
            total += itemTotal;
            
            const matchedProduct = window.havocProducts ? window.havocProducts.find(p => p.name === item.itemName) : null;
            const imgSrc = (matchedProduct && matchedProduct.image_url) ? matchedProduct.image_url : (item.itemImage || 'havoc_logo.png');

            const div = document.createElement("div");
            div.className = "cart-item";
            div.innerHTML = `
                <img src="${imgSrc}" alt="Sim" id="cartItemImage_${index}">
                <div class="cart-item-details" style="width: 100%;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:1rem;">
                        <h4 style="margin:0; flex:1; line-height:1.3; color:#0f172a; font-weight:700;">${item.itemName}</h4>
                        <button class="remove-item-btn" data-index="${index}" aria-label="Remove item" style="background:transparent;border:none;color:#94a3b8;cursor:pointer;font-size:1.8rem;line-height:0.8;padding:0;transition:0.2s;">&times;</button>
                    </div>
                    <p class="cart-item-slot" style="margin:0.2rem 0; color:#64748b; font-size:0.85rem;">${item.dateLabel}  •  ${item.slot}</p>
                    ${item.players === 2 ? `<div style="display:flex; align-items:center; gap:0.4rem; margin:0.3rem 0;"><span style="color:var(--accent-red, #e11d24); font-size:0.75rem; background:rgba(225,29,36,0.08); border:1px solid rgba(225,29,36,0.25); padding:2px 8px; border-radius:12px; font-weight:700;">👥 2 Players (Combo)</span>${item.playerTwoName ? `<span style="font-size:0.75rem; color:#64748b;">P2: ${item.playerTwoName}</span>` : ''}</div>` : ''}
                    ${item.instructor ? `<div style="display:flex; justify-content:space-between; align-items:center; margin:0.4rem 0;"><span style="color:var(--accent-red, #e11d24); font-size:0.85rem; font-weight:600; margin:0;">👨‍✈️ Instructor: ${item.instructor.name}</span><span style="color:var(--accent-red, #e11d24); font-size:0.85rem; font-weight:700;">+₹${instFee.toFixed(2)}</span></div>` : ''}
                    <div class="cart-price" style="margin-top: 0.5rem; font-weight: 800; font-size: 1.15rem; color: #0f172a;">₹${itemTotal.toFixed(2)}</div>
                </div>
            `;
            cartItemsContainer.appendChild(div);
        });
        
        if (cartCount) cartCount.innerText = cart.length;
        if (navCartCount) navCartCount.innerText = cart.length;
        if (mobileCartCount) mobileCartCount.innerText = cart.length;
        // navCartBtn is always visible — no need to toggle display
        if (cartTotal) cartTotal.innerText = `₹${total.toFixed(2)}`;
        
        const checkoutBtn = document.querySelector(".checkout-btn");
        if (checkoutBtn) {
            if (cart.length > 0) {
                checkoutBtn.disabled = false;
                checkoutBtn.style.opacity = "1";
                checkoutBtn.style.cursor = "pointer";
            } else {
                checkoutBtn.disabled = true;
                checkoutBtn.style.opacity = "0.5";
                checkoutBtn.style.cursor = "not-allowed";
            }
        }
        
        // Add listeners to remove buttons
        document.querySelectorAll(".remove-item-btn").forEach(btn => {
            btn.addEventListener("click", (e) => {
                const idx = parseInt(e.target.dataset.index, 10);
                cart.splice(idx, 1);
                localStorage.setItem("havoc_cart", JSON.stringify(cart));
                renderCart();
            });
        });
    };
    
    // Initial render
    renderCart();

    // Fetch dynamic products and slots
    async function loadProductsAndSlots() {
        try {
            const [slotsRes, productsRes] = await Promise.all([
                fetch('/api/slots'),
                fetch('/api/products')
            ]);
            
            const slots = await slotsRes.json();
            TIME_SLOTS = slots.map(s => s.time_range);

            const products = await productsRes.json();
            window.havocProducts = products; // Save globally for cart rendering
            // Save lightweight name -> image map in localStorage for instant 0ms images on checkout
            try {
                const imgCache = {};
                products.forEach(p => {
                    if (p.image_url && !p.image_url.startsWith('data:')) {
                        imgCache[p.name] = p.image_url;
                    }
                });
                localStorage.setItem("havoc_product_images", JSON.stringify(imgCache));
            } catch(e) {}
            const productGrid = document.getElementById('publicProductGrid');
            if (productGrid) {
                productGrid.innerHTML = products.map(p => {
                    let images = [];
                    try {
                        if (p.images_json) {
                            const parsed = typeof p.images_json === 'string' ? JSON.parse(p.images_json) : p.images_json;
                            if (Array.isArray(parsed) && parsed.length > 0) images = parsed;
                        }
                    } catch(e) {}
                    if (images.length === 0 && p.image_url) {
                        images = [p.image_url];
                    }

                    let imgHtml = '';
                    if (images.length > 1) {
                        const slidesHtml = images.map((src, idx) => `
                            <div class="card-slider-slide">
                                <img src="${src}" alt="${p.name} - Angle ${idx + 1}" loading="lazy">
                            </div>
                        `).join('');
                        const dotsHtml = images.map((_, idx) => `
                            <span class="card-slider-dot ${idx === 0 ? 'active' : ''}" data-index="${idx}"></span>
                        `).join('');
                        imgHtml = `
                        <div class="card-slider-wrap" data-card-id="${p.id}">
                            <div class="card-slider-track">${slidesHtml}</div>
                            <button type="button" class="card-slider-btn prev" aria-label="Previous image">&#10094;</button>
                            <button type="button" class="card-slider-btn next" aria-label="Next image">&#10095;</button>
                            <div class="card-slider-dots">${dotsHtml}</div>
                        </div>
                        `;
                    } else if (images.length === 1) {
                        imgHtml = `<img src="${images[0]}" alt="${p.name}">`;
                    } else {
                        imgHtml = `<div style="width:100%; height:250px; background:#222;"></div>`;
                    }

                    return `
                    <div class="product-card" data-category="${p.type.toLowerCase()}">
                        ${imgHtml}
                        <div class="product-info">
                            <h4>${p.name}</h4>
                            <div class="product-price">
                                ${p.compare_price && parseFloat(p.compare_price) > parseFloat(p.price) ? `<span style="text-decoration: line-through; color: #888; font-size: 0.85em; margin-right: 6px;">₹${parseFloat(p.compare_price).toFixed(2)}</span>` : ''}
                                ₹${parseFloat(p.price || 0).toFixed(2)} <span style="font-size: 0.7em; color: #888;">+ GST</span>
                            </div>
                            <div class="product-actions" style="display:flex; flex-direction:column; gap:8px; margin-top:15px;">
                                ${p.stock_quantity > 0 ? `<button class="btn btn-product add-to-cart" data-id="${p.id}" style="margin-top:0;">Add to Cart</button>` : `<button class="btn btn-product" disabled style="margin-top:0;">Sold Out</button>`}
                                <button class="btn-specs view-specs-btn" data-id="${p.id}" style="width:100%; border-radius:8px; padding:0.6rem;">View Specs</button>
                            </div>
                        </div>
                    </div>
                    `;
                }).join('');

                // Function to set up sliders with arrows, dots, swipe & auto-slideshow
                function initProductCardSliders(container) {
                    const sliders = container.querySelectorAll('.card-slider-wrap');
                    sliders.forEach(slider => {
                        const track = slider.querySelector('.card-slider-track');
                        const slides = slider.querySelectorAll('.card-slider-slide');
                        const dots = slider.querySelectorAll('.card-slider-dot');
                        const prevBtn = slider.querySelector('.card-slider-btn.prev');
                        const nextBtn = slider.querySelector('.card-slider-btn.next');
                        const count = slides.length;
                        if (count <= 1) return;

                        let currentIdx = 0;
                        let autoTimer = null;

                        const updateSlide = (idx) => {
                            currentIdx = (idx + count) % count;
                            track.style.transform = `translateX(-${currentIdx * 100}%)`;
                            dots.forEach((d, i) => d.classList.toggle('active', i === currentIdx));
                        };

                        const nextSlide = () => updateSlide(currentIdx + 1);
                        const prevSlide = () => updateSlide(currentIdx - 1);

                        // Auto slideshow every 2s
                        const startAuto = () => {
                            stopAuto();
                            autoTimer = setInterval(nextSlide, 2000);
                        };
                        const stopAuto = () => {
                            if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
                        };

                        startAuto();
                        slider.addEventListener('mouseenter', stopAuto);
                        slider.addEventListener('mouseleave', startAuto);

                        // Arrow buttons
                        if (prevBtn) {
                            prevBtn.addEventListener('click', (e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                prevSlide();
                                startAuto();
                            });
                        }
                        if (nextBtn) {
                            nextBtn.addEventListener('click', (e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                nextSlide();
                                startAuto();
                            });
                        }

                        // Dot indicators
                        dots.forEach((dot, dotIdx) => {
                            dot.addEventListener('click', (e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                updateSlide(dotIdx);
                                startAuto();
                            });
                        });

                        // Touch swipe support
                        let startX = 0;
                        let startY = 0;
                        let isSwiping = false;

                        slider.addEventListener('touchstart', (e) => {
                            stopAuto();
                            const touch = e.touches[0];
                            startX = touch.clientX;
                            startY = touch.clientY;
                            isSwiping = true;
                        }, { passive: true });

                        slider.addEventListener('touchend', (e) => {
                            if (!isSwiping) return;
                            isSwiping = false;
                            const touch = e.changedTouches[0];
                            const diffX = touch.clientX - startX;
                            const diffY = touch.clientY - startY;

                            // Only trigger horizontal swipe if horizontal movement is greater than vertical
                            if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 30) {
                                if (diffX > 0) {
                                    prevSlide();
                                } else {
                                    nextSlide();
                                }
                            }
                            startAuto();
                        }, { passive: true });
                    });
                }

                // Initialize interactive slideshows on cards
                initProductCardSliders(productGrid);

                // Intercept Add to Cart -> open modal first
                document.querySelectorAll(".add-to-cart").forEach(btn => {
                    btn.addEventListener("click", (e) => {
                        const id = e.target.getAttribute("data-id");
                        const p = products.find(prod => prod.id == id);
                        if (!p) return;
                        openModal({ 
                            id: p.id,
                            name: p.name, 
                            type: p.type, 
                            price: `₹${parseFloat(p.price).toFixed(2)}`, 
                            rawPrice: parseFloat(p.price),
                            twoPlayerPrice: p.two_player_price ? parseFloat(p.two_player_price) : null,
                            imgSrc: p.image_url, 
                            description: p.description, 
                            options: p.options, 
                            images_json: p.images_json 
                        });
                    });
                });

                // View Specs modal logic
                const formatSpecsHtml = (text, prodName) => {
                    if (!text || !text.trim()) {
                        return `<p style="color:var(--text-muted, #94a3b8); line-height:1.6;">Detailed technical specifications for <strong>${prodName || 'this simulator'}</strong> are being finalized by the engineering team. Standard 30-minute high-fidelity simulation session with professional telemetry and motion immersion included.</p>`;
                    }
                    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
                    let html = '';
                    let inList = false;
                    lines.forEach(line => {
                        if (line.startsWith('- ') || line.startsWith('* ')) {
                            if (!inList) { html += '<ul>'; inList = true; }
                            const itemText = line.replace(/^[-*]\s*/, '');
                            const colonIdx = itemText.indexOf(':');
                            if (colonIdx > 0 && colonIdx < 30) {
                                const label = itemText.substring(0, colonIdx);
                                const val = itemText.substring(colonIdx + 1);
                                html += `<li><strong style="color:#fff;">${label}:</strong>${val}</li>`;
                            } else {
                                html += `<li>${itemText}</li>`;
                            }
                        } else {
                            if (inList) { html += '</ul>'; inList = false; }
                            if (line.length < 40 && !line.endsWith('.')) {
                                html += `<h4>${line}</h4>`;
                            } else {
                                html += `<p>${line}</p>`;
                            }
                        }
                    });
                    if (inList) html += '</ul>';
                    return html;
                };

                const simModal = document.getElementById('simDetailsModal');
                const simModalClose = document.getElementById('sdmClose');
                
                document.querySelectorAll(".view-specs-btn").forEach(btn => {
                    btn.addEventListener("click", (e) => {
                        const id = e.target.getAttribute("data-id");
                        const p = products.find(prod => prod.id == id);
                        if (!p || !simModal) return;
                        
                        const sdmImg = document.getElementById('sdmImg');
                        const sdmType = document.getElementById('sdmType');
                        const sdmTitle = document.getElementById('sdmTitle');
                        const sdmPrice = document.getElementById('sdmPrice');
                        const sdmBody = document.getElementById('sdmBody');

                        if (sdmImg) { sdmImg.src = p.image_url || 'havoc_logo.png'; sdmImg.alt = p.name; }
                        if (sdmType) sdmType.textContent = (p.type || 'SIMULATOR').toUpperCase();
                        if (sdmTitle) sdmTitle.textContent = p.name;
                        if (sdmPrice) {
                            const compStr = p.compare_price && p.compare_price > p.price ? `<span style="text-decoration:line-through; color:#888; font-size:0.85em; margin-right:6px;">₹${parseFloat(p.compare_price).toFixed(2)}</span>` : '';
                            sdmPrice.innerHTML = `${compStr}₹${parseFloat(p.price).toFixed(2)}`;
                        }
                        if (sdmBody) sdmBody.innerHTML = formatSpecsHtml(p.description, p.name);

                        simModal.classList.add('open');
                        document.body.style.overflow = 'hidden';
                    });
                });

                if (simModalClose) {
                    simModalClose.onclick = () => {
                        simModal.classList.remove('open');
                        document.body.style.overflow = '';
                    };
                }
                if (simModal) {
                    simModal.onclick = (e) => {
                        if (e.target === simModal) {
                            simModal.classList.remove('open');
                            document.body.style.overflow = '';
                        }
                    };
                }

                const dynamicCategorySidebar = document.getElementById('dynamicCategorySidebar');
                if (dynamicCategorySidebar) {
                    const types = [...new Set(products.map(p => p.type).filter(Boolean))];
                    let categoryHtml = '<li class="active" data-category="all">All Simulators</li>';
                    types.forEach(t => {
                        categoryHtml += `<li data-category="${t.toLowerCase()}">${t}</li>`;
                    });
                    dynamicCategorySidebar.innerHTML = categoryHtml;
                    
                    // Add click handlers for category filtering
                    const catItems = dynamicCategorySidebar.querySelectorAll('li');
                    catItems.forEach(item => {
                        item.addEventListener('click', () => {
                            catItems.forEach(i => i.classList.remove('active'));
                            item.classList.add('active');
                            
                            const selectedCategory = item.getAttribute('data-category');
                            const productCards = productGrid.querySelectorAll('.product-card');
                            
                            productCards.forEach(card => {
                                if (selectedCategory === 'all' || card.getAttribute('data-category') === selectedCategory) {
                                    card.style.display = 'block';
                                } else {
                                    card.style.display = 'none';
                                }
                            });
                        });
                    });
                }
            }
        } catch (err) {
            console.error("Failed to load products/slots", err);
        }
    }
    
    loadProductsAndSlots();

    closeCartBtn?.addEventListener("click", () => cartDrawer?.classList.remove("open"));
    
    if (navCartBtn) {
        navCartBtn.addEventListener("click", () => {
            cartDrawer?.classList.add("open");
        });
    }
    
    // Also close the cart when "Add More Bookings" is clicked
    const addMoreBtn = document.getElementById("addMoreBtn");
    addMoreBtn?.addEventListener("click", () => cartDrawer?.classList.remove("open"));

    const instructorPromptModal = document.getElementById("instructorPromptModal");
    const instructorContainerInPrompt = document.getElementById("instructorContainer");

    const addToCartAndClose = () => {
        const instructorFee = selectedInstructor ? (selectedInstructor.fee != null ? selectedInstructor.fee : 500) : 0;
        const activeItemPrice = pendingProduct.activePrice ? `₹${pendingProduct.activePrice.toFixed(2)}` : pendingProduct.price;
        const playerTwoNameVal = document.getElementById("playerTwoNameInput")?.value.trim() || "";

        const productImg = (pendingProduct.imgSrc && !pendingProduct.imgSrc.startsWith('data:')) 
            ? pendingProduct.imgSrc 
            : ((pendingProduct.image_url && !pendingProduct.image_url.startsWith('data:')) ? pendingProduct.image_url : null);

        const cartItem = {
            id: Date.now().toString(),
            itemName: pendingProduct.name,
            itemPrice: activeItemPrice,
            itemImage: productImg,
            players: selectedPlayerCount,
            playerTwoName: selectedPlayerCount === 2 ? playerTwoNameVal : "",
            date: selectedDate.iso,
            dateLabel: selectedDate.label,
            slot: selectedSlot,
            instructor: selectedInstructor,
            instructorFee: instructorFee
        };
        
        const alreadyInCart = cart.some(item => 
            item.itemName === pendingProduct.name && 
            item.date === selectedDate.iso && 
            item.slot === selectedSlot
        );
        
        if (alreadyInCart) {
            alert("This specific time slot for this product is already in your cart!");
            return;
        }
        
        cart.push(cartItem);
        localStorage.setItem("havoc_cart", JSON.stringify(cart));
        
        renderCart();
        closeModal();
        instructorPromptModal?.classList.remove("open");
        cartDrawer?.classList.add("open");
    };

    // Confirm from modal -> add to cart
    confirmBtn?.addEventListener("click", async () => {
        if (!pendingProduct || !selectedDate || !selectedSlot) return;
        
        const alreadyInCart = cart.some(item => 
            item.itemName === pendingProduct.name && 
            item.date === selectedDate.iso && 
            item.slot === selectedSlot
        );
        
        if (alreadyInCart) {
            alert("This specific time slot for this product is already in your cart!");
            return;
        }

        selectedInstructor = null;

        if (instructorPromptModal && instructorContainerInPrompt) {
            try {
                const res = await fetch(`/api/available-instructors?date=${encodeURIComponent(selectedDate.label)}&isoDate=${encodeURIComponent(selectedDate.iso || '')}&time=${encodeURIComponent(selectedSlot)}`);
                const instructors = await res.json();
                const available = instructors.filter(i => {
                    // Prevent showing an instructor if they are already in the cart for this exact date and slot
                    const inCartForSameSlot = cart.some(item => 
                        item.date === selectedDate.iso && 
                        item.slot === selectedSlot && 
                        item.instructor && 
                        String(item.instructor.id) === String(i.id)
                    );
                    if (inCartForSameSlot) return false;

                    const instType = i.simulator_type || 'All';
                    if (instType === 'All') return true;
                    if (instType === pendingProduct.type) return true;
                    
                    const prodName = (pendingProduct.name || '').toLowerCase();
                    if (instType === 'Racing' && (prodName.includes('race') || prodName.includes('racing') || prodName.includes('f1') || prodName.includes('gt') || prodName.includes('driving'))) {
                        return true;
                    }
                    if (instType === 'Flying' && (prodName.includes('flight') || prodName.includes('flying') || prodName.includes('rc') || prodName.includes('airbus') || prodName.includes('boeing'))) {
                        return true;
                    }
                    
                    return false;
                });
                
                if (available.length > 0) {
                    instructorContainerInPrompt.style.display = 'grid';
                    instructorContainerInPrompt.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
                    instructorContainerInPrompt.style.gap = '0.6rem';
                    instructorContainerInPrompt.innerHTML = available.map(inst => `
                        <div class="pill instructor-pill" style="display:flex; flex-direction:column; align-items:center; gap:0.25rem; padding:0.65rem 0.5rem; border:1.5px solid #e2e8f0; border-radius:12px; cursor:pointer; color:#0f172a; text-align:center; transition: all 0.2s; box-sizing: border-box; width: 100%; min-width: 0; background:#f8fafc; white-space: normal; overflow: hidden;" data-id="${inst.id}">
                            ${inst.photo_url ? `<img src="${inst.photo_url}" style="width:48px;height:48px;border-radius:50%;object-fit:cover;flex-shrink:0;">` : `<div class="no-photo" style="width:48px;height:48px;border-radius:50%;background:#e2e8f0;flex-shrink:0; display:flex; align-items:center; justify-content:center; font-size:0.68rem; color:#64748b;">No Photo</div>`}
                            <div style="flex:1; margin-top:0.15rem; width: 100%; min-width: 0;">
                                <div class="inst-name" style="font-weight:700; font-size:0.84rem; line-height:1.25; overflow-wrap: anywhere; color:#0f172a;">${inst.name}</div>
                                <div class="inst-role" style="font-size:0.68rem; color:#64748b; margin-top:2px; line-height:1.25; overflow-wrap: anywhere;">${inst.role || 'Instructor'}</div>
                                ${inst.notice_hours > 0 ? `<div class="inst-badge" style="display:inline-block; margin-top:3px; font-size:0.64rem; color:var(--accent-red, #e11d24); background:rgba(225,29,36,0.08); border:1px solid rgba(225,29,36,0.25); padding:1px 5px; border-radius:10px; font-weight:700;">🌟 ${inst.notice_hours}h Prior</div>` : ''}
                            </div>
                            <div class="inst-price" style="font-weight:800; color:var(--accent-red, #e11d24); font-size:0.88rem; margin-top:0.1rem;">+ ₹${inst.fee != null ? inst.fee : 500}</div>
                            ${inst.biography ? `<div class="inst-bio-toggle" style="margin-top: 0.2rem; font-size: 0.72rem; color: #2563eb; text-decoration: underline; z-index: 2; position: relative;" onclick="event.stopPropagation(); window.openBookInstructorBio(${inst.id})">View Details</div>` : ''}
                        </div>

                    `).join("");
                    window._availableBookInstructors = available;
                    window.openBookInstructorBio = function(instId) {
                        const inst = (window._availableBookInstructors || []).find(x => x.id == instId);
                        if (!inst) return;
                        let modal = document.getElementById('bookInstructorBioModal');
                        if (!modal) {
                            modal = document.createElement('div');
                            modal.id = 'bookInstructorBioModal';
                            modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.6);backdrop-filter:blur(4px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:1.25rem;';
                            modal.onclick = e => { if (e.target === modal) modal.style.display = 'none'; };
                            document.body.appendChild(modal);
                        }
                        modal.innerHTML = `<div style="position:relative;background:#fff;color:#1e293b;border-radius:16px;width:100%;max-width:480px;max-height:85vh;overflow-y:auto;padding:1.75rem;box-shadow:0 24px 60px rgba(0,0,0,0.25);">
                            <button type="button" onclick="document.getElementById('bookInstructorBioModal').style.display='none'" style="position:absolute;top:0.85rem;right:1.1rem;background:none;border:none;font-size:1.5rem;color:#334155;cursor:pointer;line-height:1;">&times;</button>
                            ${inst.photo_url ? `<img src="${inst.photo_url}" style="width:90px;height:90px;border-radius:50%;object-fit:cover;margin-bottom:0.85rem;display:block;">` : ''}
                            <h2 style="margin:0 0 0.2rem 0;font-size:1.35rem;font-weight:800;color:#1e3a5f;">${inst.name}</h2>
                            <div style="font-size:0.82rem;font-weight:700;color:#b91c1c;text-transform:uppercase;margin-bottom:0.35rem;">${inst.role || 'Instructor'}</div>
                            <div style="font-size:0.95rem;font-weight:800;color:#e11d24;margin-bottom:1rem;">+ ₹${inst.fee != null ? inst.fee : 500}</div>
                            <div style="font-size:0.92rem;line-height:1.65;color:#334155;white-space:pre-line;">${inst.biography || ''}</div>
                        </div>`;
                        modal.style.display = 'flex';
                    };
                    
                    instructorContainerInPrompt.querySelectorAll('.instructor-pill').forEach((pill) => {
                        pill.addEventListener('click', () => {
                            const id = pill.dataset.id;
                            const instructor = available.find(i => i.id == id);
                            selectInstructor(pill, instructor, instructorContainerInPrompt);
                        });
                    });

                    if (available.length === 1) {
                        instructorContainerInPrompt.classList.add('single-instructor');
                        instructorPromptModal.classList.add('single-mode');
                    } else {
                        instructorContainerInPrompt.classList.remove('single-instructor');
                        instructorPromptModal.classList.remove('single-mode');
                    }

                    instructorPromptModal.classList.add("open");
                } else {
                    addToCartAndClose();
                }
            } catch (err) {
                console.error(err);
                addToCartAndClose();
            }
        } else {
            addToCartAndClose();
        }
    });

    document.getElementById("skipInstructorBtn")?.addEventListener("click", () => {
        selectedInstructor = null;
        addToCartAndClose();
    });

    document.getElementById("confirmInstructorBtn")?.addEventListener("click", () => {
        if (!selectedInstructor) {
            alert("Please select an instructor before pressing continue. If you do not want an instructor, press Skip.");
            return;
        }
        addToCartAndClose();
    });

    document.getElementById("instructorPromptClose")?.addEventListener("click", () => {
        instructorPromptModal?.classList.remove("open");
    });

    // Checkout -> redirect
    const checkoutBtn = document.querySelector(".checkout-btn");
    checkoutBtn?.addEventListener("click", () => {
        if (cart.length > 0) {
            const activeDeskPass = localStorage.getItem('havoc_active_desk_pass');
            if (activeDeskPass) {
                window.location.href = `/checkout?desk_pass=${encodeURIComponent(activeDeskPass)}`;
            } else {
                window.location.href = "/checkout";
            }
        }
    });

    // =============================================
    // Filtering Logic
    // =============================================
    const sortSelect = document.querySelector(".sort-select");
    const productCards = document.querySelectorAll(".product-card");
    const productCountSpan = document.querySelector(".product-filters span");

    sortSelect?.addEventListener("change", (e) => {
        const filter = e.target.value;
        let visibleCount = 0;

        productCards.forEach(card => {
            const category = card.dataset.category;
            if (filter === "Racing Simulators" && category !== "racing") {
                card.style.display = "none";
            } else if (filter === "Flight Simulators" && category !== "flight") {
                card.style.display = "none";
            } else {
                card.style.display = "block";
                visibleCount++;
            }
        });
        
        if (productCountSpan) {
            productCountSpan.innerText = `${visibleCount} products`;
        }
    });
});
