// Upgrader Minigame Engine
class UpgraderEngine {
  constructor() {
    this.stakeMode = 'balance'; // 'balance' or 'item'
    this.stakeBalance = 500;
    this.stakedItem = null;
    this.targetSkin = null;
    this.isUpgrading = false;
    this.currentRotation = 0;
  }

  init() {
    // Default target skin (pick a nice covert/classified from UPGRADE_SKINS)
    if (window.UPGRADE_SKINS && window.UPGRADE_SKINS.length > 0) {
      const candidates = window.UPGRADE_SKINS.filter(s => s.price >= 1500 && s.price <= 3500);
      this.targetSkin = candidates[0] || window.UPGRADE_SKINS[10];
    }
  }

  getStakeValue() {
    if (this.stakeMode === 'item' && this.stakedItem) {
      return this.stakedItem.price || 0;
    }
    return this.stakeBalance;
  }

  calculateChance() {
    if (!this.targetSkin) return 0;
    const stake = this.getStakeValue();
    const target = this.targetSkin.price || 1;

    // Mathematical formula with 92% RTP (8% house edge typical of CS2 upgrader sites)
    let chance = (stake / target) * 92;
    chance = Math.max(1, Math.min(80, chance)); // capped between 1% and 80%
    return chance;
  }

  getMultiplier() {
    const chance = this.calculateChance();
    if (chance <= 0) return 1;
    return (100 / chance).toFixed(2);
  }

  selectTarget(skin) {
    this.targetSkin = skin;
    this.updateUI();
  }

  setStakeBalance(amount) {
    this.stakeMode = 'balance';
    this.stakedItem = null;
    this.stakeBalance = Math.max(10, parseInt(amount) || 10);
    this.updateUI();
  }

  setStakedItem(item) {
    this.stakeMode = 'item';
    this.stakedItem = item;
    this.updateUI();
  }

  updateUI() {
    const chance = this.calculateChance();
    const mult = this.getMultiplier();
    const stakeVal = this.getStakeValue();

    // Update center wheel percent and multiplier
    const chanceEl = document.getElementById('upgrader-chance-val');
    const multEl = document.getElementById('upgrader-mult-val');
    const rollBtn = document.getElementById('upgrader-roll-btn');
    const svgCircle = document.getElementById('upgrader-sector-path');

    if (chanceEl) chanceEl.textContent = chance.toFixed(2) + '%';
    if (multEl) multEl.textContent = mult + 'x';

    // SVG arc for winning sector
    if (svgCircle) {
      const radius = 130;
      const circumference = 2 * Math.PI * radius;
      const strokeDashoffset = circumference * (1 - chance / 100);
      svgCircle.style.strokeDasharray = `${circumference} ${circumference}`;
      svgCircle.style.strokeDashoffset = strokeDashoffset;
    }

    // Update target card
    const targetContainer = document.getElementById('upgrader-target-card');
    if (targetContainer && this.targetSkin) {
      targetContainer.style.setProperty('--rarity-color', this.targetSkin.rarity_color || '#eb4b4b');
      targetContainer.innerHTML = `
        <div class="target-card-inner">
          <div class="target-img">
            <img src="${this.targetSkin.image}" alt="${this.targetSkin.name}" onerror="this.src='./assets/images/boykisser_avatar.svg'" />
          </div>
          <div class="target-title">${this.targetSkin.name}</div>
          <div class="target-price">${AppState.formatRubles(this.targetSkin.price)}</div>
          <span class="target-rarity-badge" style="background:${this.targetSkin.rarity_color}">${this.targetSkin.rarity_name || 'Скин'}</span>
        </div>
      `;
    }

    // Update stake card
    const stakeContainer = document.getElementById('upgrader-stake-card');
    if (stakeContainer) {
      if (this.stakeMode === 'item' && this.stakedItem) {
        stakeContainer.innerHTML = `
          <div class="staked-item-preview">
            <img src="${this.stakedItem.image}" alt="${this.stakedItem.name}" onerror="this.src='./assets/images/boykisser_avatar.svg'" />
            <div class="staked-info">
              <div class="staked-name">${this.stakedItem.name}</div>
              <div class="staked-val">${AppState.formatRubles(this.stakedItem.price)}</div>
            </div>
            <button class="btn-clear-stake" onclick="window.upgraderEngine.setStakeBalance(500)">✕</button>
          </div>
        `;
      } else {
        stakeContainer.innerHTML = `
          <div class="balance-stake-control">
            <div class="stake-input-group">
              <span class="currency-tag">₽</span>
              <input type="number" id="upgrader-balance-input" value="${this.stakeBalance}" min="10" step="50" onchange="window.upgraderEngine.setStakeBalance(this.value)" />
            </div>
            <div class="quick-stake-pills">
              <button onclick="window.upgraderEngine.setStakeBalance(100)">100</button>
              <button onclick="window.upgraderEngine.setStakeBalance(500)">500</button>
              <button onclick="window.upgraderEngine.setStakeBalance(2500)">2.5k</button>
              <button onclick="window.upgraderEngine.setStakeBalance(10000)">10k</button>
              <button onclick="window.upgraderEngine.setStakeBalance(window.upgraderEngine.stakeBalance * 2)">2X</button>
              <button onclick="window.upgraderEngine.setStakeBalance(Math.floor(window.upgraderEngine.stakeBalance / 2))">1/2</button>
            </div>
          </div>
        `;
      }
    }

    if (rollBtn) {
      const userBal = window.appState.getBalance();
      if (this.stakeMode === 'balance' && userBal < stakeVal) {
        rollBtn.disabled = true;
        rollBtn.textContent = 'Недостаточно средств (пополнить)';
      } else if (!this.targetSkin) {
        rollBtn.disabled = true;
        rollBtn.textContent = 'Выберите предмет';
      } else {
        rollBtn.disabled = false;
        rollBtn.textContent = `Апгрейд за ${AppState.formatRubles(stakeVal)} ⚡`;
      }
    }
  }

  roll(onResult) {
    if (this.isUpgrading || !this.targetSkin) return;

    const stakeVal = this.getStakeValue();
    const chance = this.calculateChance();

    if (this.stakeMode === 'balance') {
      if (!window.appState.deductBalance(stakeVal)) {
        if (window.openBalanceModal) window.openBalanceModal();
        return;
      }
    } else if (this.stakeMode === 'item' && this.stakedItem) {
      window.appState.removeItem(this.stakedItem.instanceId);
    }

    this.isUpgrading = true;
    window.sounds.playUpgradeSpin();

    const rollBtn = document.getElementById('upgrader-roll-btn');
    if (rollBtn) rollBtn.disabled = true;

    // Win condition:
    // Sector starts at angle 0 deg and spans `winAngle` degrees (clockwise).
    // Angle range: [0, 360).
    const winAngle = (chance / 100) * 360;
    const isWin = Math.random() * 100 <= chance;

    // Determine target landing angle
    let targetAngle;
    if (isWin) {
      // Pick random angle inside [2, winAngle - 2]
      targetAngle = Math.random() * (winAngle - 4) + 2;
    } else {
      // Pick random angle outside [winAngle + 2, 358]
      targetAngle = Math.random() * (356 - winAngle) + winAngle + 2;
    }

    // Add 4 to 6 full rotations (1440 - 2160 deg)
    const extraRotations = 360 * (Math.floor(Math.random() * 2) + 4);
    const finalRotation = this.currentRotation + extraRotations + (targetAngle - (this.currentRotation % 360));
    this.currentRotation = finalRotation;

    const needleEl = document.getElementById('upgrader-wheel-needle');
    if (needleEl) {
      needleEl.style.transition = 'transform 3.8s cubic-bezier(0.12, 0.9, 0.22, 1)';
      needleEl.style.transform = `rotate(${finalRotation}deg)`;
    }

    setTimeout(() => {
      this.isUpgrading = false;

      if (isWin) {
        window.sounds.playUpgradeWin();
        const wonItem = window.appState.addItem(this.targetSkin);
        window.liveFeed && window.liveFeed.pushUserDrop(this.targetSkin);
        window.appState.recordUpgrade(true, stakeVal, this.targetSkin.price);
      } else {
        window.sounds.playUpgradeLose();
        window.appState.recordUpgrade(false, stakeVal, this.targetSkin.price);
      }

      // Reset staked item if consumed
      if (this.stakeMode === 'item') {
        this.stakedItem = null;
        this.stakeMode = 'balance';
      }

      this.updateUI();
      onResult && onResult(isWin, this.targetSkin, stakeVal);
    }, 4000);
  }
}

window.upgraderEngine = new UpgraderEngine();
