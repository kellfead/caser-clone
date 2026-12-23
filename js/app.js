// Caser.one Main Application Controller
document.addEventListener('DOMContentLoaded', () => {
  // Initialize Subsystems
  window.liveFeed = new LiveDropFeed('sidebar-drops-scroll');
  window.liveFeed.init();

  if (window.upgraderEngine) {
    window.upgraderEngine.init();
  }

  // Bind Header Balance & Inventory Listeners
  window.appState.subscribe(state => {
    const balEl = document.getElementById('user-balance-val');
    const invCountEl = document.getElementById('user-inv-count');
    const invValEl = document.getElementById('user-inv-val');

    if (balEl) balEl.textContent = AppState.formatRubles(state.getBalance());
    if (invCountEl) invCountEl.textContent = state.getInventory().length;
    if (invValEl) invValEl.textContent = AppState.formatRubles(state.getInventoryValue());

    // Update case action button if on case detail view
    updateCaseActionCTA();
  });

  // Render initial Cases Grid
  renderCases();
  initCategoryTabs();
  initSearchAndSort();
  initUpgraderTargetPicker();
});

// --- Tab Switching ---
function switchTab(tabName) {
  document.querySelectorAll('.tab-page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));

  const targetPage = document.getElementById(`page-${tabName}`);
  const targetNav = document.getElementById(`nav-${tabName}`);

  if (targetPage) targetPage.classList.add('active');
  if (targetNav) targetNav.classList.add('active');

  if (tabName === 'inventory') {
    renderInventory();
  } else if (tabName === 'upgrader') {
    window.upgraderEngine.updateUI();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}
window.switchTab = switchTab;

// --- Render Cases Catalog ---
let activeCategory = 'all';
let searchQuery = '';
let currentSort = 'default';

function renderCases() {
  const container = document.getElementById('cases-grid');
  if (!container || !window.CASES_DATA) return;

  let filtered = window.CASES_DATA;

  // Filter by category
  if (activeCategory !== 'all') {
    filtered = filtered.filter(c => c.section_slug === activeCategory);
  }

  // Filter by search query
  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase().trim();
    filtered = filtered.filter(c => (c.title || '').toLowerCase().includes(q));
  }

  // Sort
  if (currentSort === 'price_asc') {
    filtered = [...filtered].sort((a, b) => a.price - b.price);
  } else if (currentSort === 'price_desc') {
    filtered = [...filtered].sort((a, b) => b.price - a.price);
  } else if (currentSort === 'popular') {
    filtered = [...filtered].sort((a, b) => (b.total_opens || 0) - (a.total_opens || 0));
  }

  container.innerHTML = '';

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <img src="./assets/images/boykisser_empty.svg" alt="Empty" />
        <div class="empty-title">Кейсы не найдены, ня~</div>
        <div class="empty-desc">Попробуй изменить категорию или поисковый запрос!</div>
      </div>
    `;
    return;
  }

  filtered.forEach(c => {
    const card = document.createElement('div');
    card.className = 'case-card';
    card.onclick = () => openCaseDetailView(c);

    const priceFormatted = AppState.formatRubles(c.price);
    const opensFormatted = c.total_opens ? `${(c.total_opens / 1000).toFixed(0)}k откр.` : '';
    const imgSrc = c.local_image || c.remote_image || './assets/images/boykisser_placeholder.svg';

    card.innerHTML = `
      <div class="case-card-header">
        <span class="case-category-badge">${c.section_name || 'CS2'}</span>
        ${opensFormatted ? `<span class="case-opens-badge">${opensFormatted}</span>` : ''}
      </div>
      <div class="case-card-image">
        <img src="${imgSrc}" alt="${c.title}" loading="lazy" onerror="this.onerror=null; this.src='./assets/images/boykisser_avatar.svg';" />
      </div>
      <div class="case-card-info">
        <div class="case-card-title">${c.title}</div>
        <div class="case-card-price">${priceFormatted}</div>
      </div>
      <button class="case-card-open-btn">Открыть кейс</button>
    `;

    container.appendChild(card);
  });

  const countBadge = document.getElementById('total-cases-count');
  if (countBadge) countBadge.textContent = `${filtered.length} кейсов`;
}

function initCategoryTabs() {
  const tabs = document.querySelectorAll('.category-tab-btn');
  tabs.forEach(btn => {
    btn.onclick = () => {
      tabs.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeCategory = btn.dataset.category || 'all';
      renderCases();
    };
  });
}

function initSearchAndSort() {
  const searchInput = document.getElementById('case-search-input');
  if (searchInput) {
    searchInput.oninput = (e) => {
      searchQuery = e.target.value;
      renderCases();
    };
  }

  const sortSelect = document.getElementById('case-sort-select');
  if (sortSelect) {
    sortSelect.onchange = (e) => {
      currentSort = e.target.value;
      renderCases();
    };
  }
}

// --- Dedicated Case Detail View (Caser.one Replica) ---
let activeCasePoolFilter = 'all';

function openCaseDetailView(caseData) {
  window.rouletteEngine.setCase(caseData);
  window.rouletteEngine.setCount(1);

  // Fill Header & Breadcrumbs
  const titleEl = document.getElementById('case-detail-title');
  const catEl = document.getElementById('case-detail-cat');
  const heroImg = document.getElementById('case-hero-box-img');

  if (titleEl) titleEl.textContent = caseData.title;
  if (catEl) catEl.textContent = caseData.section_name || 'CS2 Кейс';
  if (heroImg) {
    heroImg.src = caseData.local_image || caseData.remote_image || './assets/images/boykisser_placeholder.svg';
  }

  // Reset display: show 3D box, hide roulette arena
  const boxWrap = document.getElementById('case-hero-box-wrap');
  const trackArena = document.getElementById('roulette-track-arena');
  if (boxWrap) boxWrap.style.display = 'flex';
  if (trackArena) {
    trackArena.classList.remove('active');
    trackArena.innerHTML = '';
  }

  // Count buttons
  document.querySelectorAll('.btn-multi-count').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.count === '1');
    btn.onclick = () => {
      document.querySelectorAll('.btn-multi-count').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const count = parseInt(btn.dataset.count) || 1;
      window.rouletteEngine.setCount(count);
      updateCaseActionCTA();
    };
  });

  // Fast Spin Toggle
  const fastBtn = document.getElementById('btn-fast-toggle');
  if (fastBtn) {
    fastBtn.classList.toggle('active', window.appState.fastSpin);
    fastBtn.onclick = () => {
      const isFast = window.appState.toggleFastSpin();
      fastBtn.classList.toggle('active', isFast);
    };
  }

  // Demo Open Button
  const demoBtn = document.getElementById('btn-demo-open');
  if (demoBtn) {
    demoBtn.onclick = () => executeCaseSpin(true);
  }

  updateCaseActionCTA();
  renderCaseDropPool(caseData);

  // Switch to case detail page
  document.querySelectorAll('.tab-page').forEach(p => p.classList.remove('active'));
  const page = document.getElementById('page-case-detail');
  if (page) page.classList.add('active');

  window.scrollTo({ top: 0, behavior: 'smooth' });
}
window.openCaseDetailView = openCaseDetailView;

function updateCaseActionCTA() {
  const ctaBtn = document.getElementById('btn-case-open-cta');
  if (!ctaBtn || !window.rouletteEngine.currentCase) return;

  const count = window.rouletteEngine.openCount;
  const total = window.rouletteEngine.currentCase.price * count;
  const userBal = window.appState.getBalance();

  if (userBal < total) {
    ctaBtn.classList.add('need-bal');
    ctaBtn.textContent = `Пополнить баланс (+${AppState.formatRubles(total - userBal)})`;
    ctaBtn.onclick = () => window.openBalanceModal();
  } else {
    ctaBtn.classList.remove('need-bal');
    ctaBtn.textContent = `ОТКРЫТЬ ${count > 1 ? `x${count} ` : ''}ЗА ${AppState.formatRubles(total)} ✨`;
    ctaBtn.onclick = () => executeCaseSpin(false);
  }
}

function executeCaseSpin(isDemo = false) {
  const boxWrap = document.getElementById('case-hero-box-wrap');
  const trackArena = document.getElementById('roulette-track-arena');
  const ctaBtn = document.getElementById('btn-case-open-cta');

  if (ctaBtn) ctaBtn.disabled = true;

  // Transition from 3D box to roulette arena
  if (boxWrap) boxWrap.style.display = 'none';
  if (trackArena) trackArena.classList.add('active');

  window.rouletteEngine.startSpin(trackArena, isDemo, (wonDrops) => {
    if (ctaBtn) ctaBtn.disabled = false;
    showWinModal(wonDrops, isDemo);
    updateCaseActionCTA();
  });
}

function renderCaseDropPool(caseData) {
  const container = document.getElementById('drop-pool-grid');
  if (!container) return;

  container.innerHTML = '';
  const items = caseData.items || [];

  // Filter if needed
  let displayItems = items;
  if (activeCasePoolFilter !== 'all') {
    displayItems = items.filter(it => it.rarity === activeCasePoolFilter);
  }

  displayItems.forEach(it => {
    const card = document.createElement('div');
    card.className = `pool-skin-card ${it.rarity || 'milspec'}`;
    card.style.setProperty('--rarity-color', it.rarity_color || '#4b69ff');

    const cleanName = (it.name || '').replace(/★\s*/g, '');
    const img = it.image || './assets/images/boykisser_placeholder.svg';

    card.innerHTML = `
      <div class="pool-skin-img">
        <img src="${img}" alt="${cleanName}" loading="lazy" onerror="this.onerror=null; this.src='./assets/images/boykisser_avatar.svg';" />
      </div>
      <div class="pool-skin-name" title="${it.name}">${cleanName}</div>
      <div class="pool-skin-price">${AppState.formatRubles(it.price)}</div>
      <div class="pool-skin-rarity" style="color:${it.rarity_color}">${it.rarity_name || 'Скин'}</div>
    `;

    container.appendChild(card);
  });

  // Bind Rarity Filters
  document.querySelectorAll('.btn-rarity-filter').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.btn-rarity-filter').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeCasePoolFilter = btn.dataset.rarity || 'all';
      renderCaseDropPool(caseData);
    };
  });
}

// --- Won Drops Modal ---
function showWinModal(wonDrops, isDemo = false) {
  const modal = document.getElementById('win-drop-modal');
  if (!modal) return;

  const dropsContainer = document.getElementById('win-drops-list');
  dropsContainer.innerHTML = '';

  const totalValue = wonDrops.reduce((sum, d) => sum + (d.price || 0), 0);
  document.getElementById('win-total-val').textContent = AppState.formatRubles(totalValue);

  const titleEl = document.getElementById('win-modal-title');
  if (titleEl) {
    titleEl.textContent = isDemo ? 'Демо-дроп! (Тестовое открытие) 🎮' : 'Поздравляем с дропом! ✨';
  }

  wonDrops.forEach(drop => {
    const card = document.createElement('div');
    card.className = `win-drop-item ${drop.rarity || 'milspec'}`;
    card.style.setProperty('--rarity-color', drop.rarity_color || '#ffd700');

    const cleanName = (drop.name || '').replace(/★\s*/g, '');
    const img = drop.image || './assets/images/boykisser_placeholder.svg';

    card.innerHTML = `
      <div style="font-size:9px; font-weight:800; color:#000; background:${drop.rarity_color}; padding:2px 6px; border-radius:6px; display:inline-block;">
        ${drop.rarity_name || 'Скин'}
      </div>
      <img src="${img}" alt="${cleanName}" onerror="this.onerror=null; this.src='./assets/images/boykisser_avatar.svg';" />
      <div class="win-drop-item-title">${cleanName}</div>
      <div class="win-drop-item-wear">${drop.wear || 'Прямо с завода'} <span style="color:var(--powder-pink)">(${drop.float || '0.024'})</span></div>
      <div class="win-drop-item-price">${AppState.formatRubles(drop.price)}</div>
    `;
    dropsContainer.appendChild(card);
  });

  // Action Buttons
  const sellAllBtn = document.getElementById('win-sell-all-btn');
  if (sellAllBtn) {
    if (isDemo) {
      sellAllBtn.style.display = 'none';
    } else {
      sellAllBtn.style.display = 'inline-block';
      sellAllBtn.textContent = `💰 Продать все за ${AppState.formatRubles(totalValue)}`;
      sellAllBtn.onclick = () => {
        wonDrops.forEach(d => {
          const item = window.appState.getInventory().find(it => it.name === d.name);
          if (item) window.appState.sellItem(item.instanceId);
        });
        closeWinModal();
      };
    }
  }

  const keepBtn = document.getElementById('win-keep-btn');
  if (keepBtn) {
    keepBtn.textContent = isDemo ? 'Отлично 👍' : '📥 В инвентарь';
    keepBtn.onclick = () => closeWinModal();
  }

  const retryBtn = document.getElementById('win-retry-btn');
  if (retryBtn) {
    retryBtn.onclick = () => {
      closeWinModal();
      executeCaseSpin(isDemo);
    };
  }

  modal.classList.add('open');
  spawnConfetti();
}

function closeWinModal() {
  const modal = document.getElementById('win-drop-modal');
  if (modal) modal.classList.remove('open');

  // Reset 3D box view
  const boxWrap = document.getElementById('case-hero-box-wrap');
  const trackArena = document.getElementById('roulette-track-arena');
  if (boxWrap) boxWrap.style.display = 'flex';
  if (trackArena) {
    trackArena.classList.remove('active');
    trackArena.innerHTML = '';
  }
}
window.closeWinModal = closeWinModal;

// --- Virtual Balance Modal ---
function openBalanceModal() {
  const modal = document.getElementById('balance-modal');
  if (!modal) return;

  const currentBalEl = document.getElementById('modal-current-balance');
  if (currentBalEl) {
    currentBalEl.textContent = AppState.formatRubles(window.appState.getBalance());
  }

  modal.classList.add('open');
  document.body.classList.add('modal-locked');
}
window.openBalanceModal = openBalanceModal;

function closeBalanceModal() {
  const modal = document.getElementById('balance-modal');
  if (modal) modal.classList.remove('open');
  document.body.classList.remove('modal-locked');
}
window.closeBalanceModal = closeBalanceModal;

function addVirtualBalance(amount) {
  window.appState.addBalance(amount);
  const currentBalEl = document.getElementById('modal-current-balance');
  if (currentBalEl) {
    currentBalEl.textContent = AppState.formatRubles(window.appState.getBalance());
  }
  updateCaseActionCTA();
  spawnConfetti();
}
window.addVirtualBalance = addVirtualBalance;

function addCustomVirtualBalance() {
  const input = document.getElementById('custom-balance-input');
  if (!input) return;
  const val = parseInt(input.value) || 0;
  if (val > 0) {
    addVirtualBalance(val);
    input.value = '';
  }
}
window.addCustomVirtualBalance = addCustomVirtualBalance;

function resetVirtualBalance() {
  window.appState.resetBalance(50000);
  const currentBalEl = document.getElementById('modal-current-balance');
  if (currentBalEl) {
    currentBalEl.textContent = AppState.formatRubles(window.appState.getBalance());
  }
  updateCaseActionCTA();
}
window.resetVirtualBalance = resetVirtualBalance;

// --- User Inventory Page ---
function renderInventory() {
  const container = document.getElementById('inventory-items-grid');
  if (!container) return;

  const inv = window.appState.getInventory();
  const totalCountEl = document.getElementById('inv-total-count');
  if (totalCountEl) totalCountEl.textContent = inv.length;

  container.innerHTML = '';

  if (inv.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <img src="./assets/images/boykisser_empty.svg" alt="Empty" />
        <div class="empty-title">Твой инвентарь пуст, ня~</div>
        <div class="empty-desc">Открывай кейсики или побеждай в апгрейде, чтобы получить скины! :3</div>
        <button class="btn-primary" onclick="switchTab('cases')">Перейти к кейсам 📦</button>
      </div>
    `;
    const sellAllBtn = document.getElementById('inv-sell-all-btn');
    if (sellAllBtn) sellAllBtn.disabled = true;
    return;
  }

  const sellAllBtn = document.getElementById('inv-sell-all-btn');
  if (sellAllBtn) {
    sellAllBtn.disabled = false;
    sellAllBtn.textContent = `💰 Продать все предметы за ${AppState.formatRubles(window.appState.getInventoryValue())}`;
    sellAllBtn.onclick = () => {
      window.appState.sellAll();
      renderInventory();
    };
  }

  inv.forEach(item => {
    const card = document.createElement('div');
    card.className = `inv-item-card ${item.rarity || 'milspec'}`;
    card.style.setProperty('--rarity-color', item.rarity_color || '#4b69ff');

    const cleanName = (item.name || '').replace(/★\s*/g, '');
    const img = item.image || './assets/images/boykisser_placeholder.svg';

    card.innerHTML = `
      <div class="inv-item-badge" style="background:${item.rarity_color}">${item.rarity_name || 'Скин'}</div>
      <div class="inv-item-img">
        <img src="${img}" alt="${cleanName}" loading="lazy" onerror="this.onerror=null; this.src='./assets/images/boykisser_avatar.svg';" />
      </div>
      <div class="inv-item-title">${cleanName}</div>
      <div class="inv-item-wear">${item.wear || 'Прямо с завода'}</div>
      <div class="inv-item-price">${AppState.formatRubles(item.price)}</div>
      <div class="inv-item-actions">
        <button class="btn-inv-sell" onclick="sellSingleItem('${item.instanceId}')">Продать</button>
        <button class="btn-inv-upgrade" onclick="sendToUpgrader('${item.instanceId}')">В апгрейд ⚡</button>
      </div>
    `;
    container.appendChild(card);
  });
}

function sellSingleItem(instanceId) {
  window.appState.sellItem(instanceId);
  renderInventory();
}
window.sellSingleItem = sellSingleItem;

function sendToUpgrader(instanceId) {
  const item = window.appState.getInventory().find(it => it.instanceId === instanceId);
  if (item) {
    window.upgraderEngine.setStakedItem(item);
    switchTab('upgrader');
  }
}
window.sendToUpgrader = sendToUpgrader;

// --- Upgrader Target Picker ---
function initUpgraderTargetPicker() {
  const container = document.getElementById('upgrader-skins-catalog');
  if (!container || !window.UPGRADE_SKINS) return;

  const searchInput = document.getElementById('upgrader-search-input');
  const sortSelect = document.getElementById('upgrader-sort-select');

  function updateList() {
    let skins = window.UPGRADE_SKINS;
    const q = searchInput ? searchInput.value.toLowerCase().trim() : '';

    if (q) {
      skins = skins.filter(s => (s.name || '').toLowerCase().includes(q));
    }

    const sort = sortSelect ? sortSelect.value : 'price_asc';
    if (sort === 'price_asc') {
      skins = [...skins].sort((a, b) => a.price - b.price);
    } else if (sort === 'price_desc') {
      skins = [...skins].sort((a, b) => b.price - a.price);
    }

    container.innerHTML = '';
    skins.slice(0, 100).forEach(skin => {
      const el = document.createElement('div');
      el.className = `upgrader-picker-card ${skin.rarity || 'milspec'}`;
      el.style.setProperty('--rarity-color', skin.rarity_color || '#4b69ff');

      const isCurrent = window.upgraderEngine.targetSkin && window.upgraderEngine.targetSkin.name === skin.name;
      if (isCurrent) el.classList.add('selected');

      const cleanName = (skin.name || '').replace(/★\s*/g, '');
      const img = skin.image || './assets/images/boykisser_placeholder.svg';

      el.innerHTML = `
        <div class="picker-card-img">
          <img src="${img}" alt="${cleanName}" loading="lazy" onerror="this.onerror=null; this.src='./assets/images/boykisser_avatar.svg';" />
        </div>
        <div class="picker-card-info">
          <div class="picker-card-name">${cleanName}</div>
          <div class="picker-card-price">${AppState.formatRubles(skin.price)}</div>
        </div>
      `;

      el.onclick = () => {
        document.querySelectorAll('.upgrader-picker-card').forEach(c => c.classList.remove('selected'));
        el.classList.add('selected');
        window.upgraderEngine.selectTarget(skin);
      };

      container.appendChild(el);
    });
  }

  if (searchInput) searchInput.oninput = updateList;
  if (sortSelect) sortSelect.onchange = updateList;

  updateList();

  const rollBtn = document.getElementById('upgrader-roll-btn');
  if (rollBtn) {
    rollBtn.onclick = () => {
      window.upgraderEngine.roll((isWin, targetSkin, stakeVal) => {
        showUpgradeResultModal(isWin, targetSkin, stakeVal);
      });
    };
  }
}

// --- Upgrade Result Modal ---
function showUpgradeResultModal(isWin, targetSkin, stakeVal) {
  const modal = document.getElementById('upgrade-result-modal');
  if (!modal) return;

  const content = document.getElementById('upgrade-result-content');
  if (isWin) {
    content.innerHTML = `
      <div style="font-size:18px; font-weight:900; color:var(--neon-pink); margin-bottom:12px;">УСПЕХ! ВЫИГРЫШ ✨</div>
      <div style="width:140px; height:90px; margin:0 auto 10px;">
        <img src="${targetSkin.image}" alt="${targetSkin.name}" style="max-width:100%; max-height:100%; object-fit:contain;" />
      </div>
      <div style="font-size:15px; font-weight:900; color:#fff; margin-bottom:4px;">${targetSkin.name}</div>
      <div style="font-size:18px; font-weight:900; color:var(--neon-gold); margin-bottom:12px;">${AppState.formatRubles(targetSkin.price)}</div>
      <div style="font-size:12px; color:var(--powder-pink); margin-bottom:20px;">Поздравляем! Предмет добавлен в твой инвентарь~ :3 ♥</div>
      <button class="btn-primary" onclick="closeUpgradeResultModal()">Забрать в инвентарь 📥</button>
    `;
    spawnConfetti();
  } else {
    content.innerHTML = `
      <div style="font-size:18px; font-weight:900; color:#ff4757; margin-bottom:12px;">НЕУДАЧА... 🐾</div>
      <div style="width:90px; height:90px; margin:0 auto 10px;">
        <img src="./assets/images/boykisser_empty.svg" alt="Lose" style="width:100%; height:100%;" />
      </div>
      <div style="font-size:14px; font-weight:800; color:#fff; margin-bottom:6px;">Ставка ${AppState.formatRubles(stakeVal)} сгорела</div>
      <div style="font-size:12px; color:var(--powder-pink); margin-bottom:20px;">Не расстраивайся, котик! В следующий раз обязательно повезет~ UwU</div>
      <button class="btn-primary" onclick="closeUpgradeResultModal()">Попробовать снова 🔄</button>
    `;
  }

  modal.classList.add('open');
}

function closeUpgradeResultModal() {
  const modal = document.getElementById('upgrade-result-modal');
  if (modal) modal.classList.remove('open');
}
window.closeUpgradeResultModal = closeUpgradeResultModal;

// --- Confetti Generator ---
function spawnConfetti() {
  const colors = ['#ff2a85', '#ff1493', '#bd93f9', '#ffd700', '#ffffff', '#ffb6c1'];
  for (let i = 0; i < 40; i++) {
    const el = document.createElement('div');
    el.className = 'confetti-particle';
    el.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
    el.style.left = `${Math.random() * 100}vw`;
    el.style.top = `-20px`;
    el.style.transform = `rotate(${Math.random() * 360}deg)`;
    el.style.animationDuration = `${Math.random() * 2 + 1.5}s`;
    el.style.animationDelay = `${Math.random() * 0.3}s`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 4000);
  }
}
