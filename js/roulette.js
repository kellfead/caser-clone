// CS2 Roulette & Case Opening Engine
class RouletteEngine {
  constructor() {
    this.isSpinning = false;
    this.currentCase = null;
    this.openCount = 1; // 1, 2, 3, 4, 5
    this.isDemo = false;
  }

  setCase(caseData) {
    this.currentCase = caseData;
  }

  setCount(count) {
    this.openCount = Math.max(1, Math.min(5, parseInt(count) || 1));
  }

  // Pick random drop using authentic CS2 case drop weights
  pickRandomDrop(caseData) {
    const items = caseData.items || [];
    if (items.length === 0) {
      return {
        name: 'AK-47 | Redline',
        weapon: 'AK-47',
        skin: 'Redline',
        rarity: 'classified',
        rarity_color: '#d32ce6',
        rarity_name: 'Засекреченное',
        price: 2500,
        image: ''
      };
    }

    const totalWeight = items.reduce((sum, it) => sum + (it.weight || 10), 0);
    let rand = Math.random() * totalWeight;

    let chosen = items[0];
    for (const item of items) {
      rand -= (item.weight || 10);
      if (rand <= 0) {
        chosen = item;
        break;
      }
    }

    // Wear and float calculation
    const wears = [
      { name: 'Прямо с завода (FN)', minFloat: 0.01, maxFloat: 0.069, mult: 1.25 },
      { name: 'Немного поношенное (MW)', minFloat: 0.07, maxFloat: 0.149, mult: 1.05 },
      { name: 'После полевых (FT)', minFloat: 0.15, maxFloat: 0.379, mult: 1.0 },
      { name: 'Поношенное (WW)', minFloat: 0.38, maxFloat: 0.449, mult: 0.85 },
      { name: 'Закаленное в боях (BS)', minFloat: 0.45, maxFloat: 0.989, mult: 0.75 }
    ];

    const chosenWear = wears[Math.floor(Math.random() * wears.length)];
    const floatVal = (Math.random() * (chosenWear.maxFloat - chosenWear.minFloat) + chosenWear.minFloat).toFixed(4);
    const finalPrice = Math.max(20, Math.round(chosen.price * chosenWear.mult));

    return {
      ...chosen,
      wear: chosenWear.name,
      float: floatVal,
      price: finalPrice
    };
  }

  generateReelItems(caseData, winningItem, count = 55, winIndex = 46) {
    const pool = caseData.items || [];
    const reel = [];

    for (let i = 0; i < count; i++) {
      if (i === winIndex) {
        reel.push(winningItem);
      } else {
        const randomItem = pool[Math.floor(Math.random() * pool.length)];
        reel.push(randomItem);
      }
    }
    return reel;
  }

  startSpin(containerEl, isDemo = false, onComplete) {
    if (this.isSpinning || !this.currentCase) return;

    this.isDemo = isDemo;
    const totalPrice = this.currentCase.price * this.openCount;

    if (!isDemo) {
      if (window.appState.getBalance() < totalPrice) {
        if (window.openBalanceModal) window.openBalanceModal();
        return;
      }
      // Deduct balance
      window.appState.deductBalance(totalPrice);
      window.appState.recordCaseOpen(totalPrice, this.openCount);
    }

    this.isSpinning = true;
    window.sounds.playWhoosh();

    const isFast = window.appState.fastSpin;
    const count = this.openCount;
    const wonDrops = [];

    // Build reels structure
    containerEl.innerHTML = '';
    const reelsWrapper = document.createElement('div');
    reelsWrapper.className = `roulette-reels-stack count-${count}`;
    containerEl.appendChild(reelsWrapper);

    const reelInstances = [];

    for (let c = 0; c < count; c++) {
      const drop = this.pickRandomDrop(this.currentCase);
      wonDrops.push(drop);

      const winIndex = isFast ? 10 : 46;
      const totalReelCount = isFast ? 15 : 55;
      const reelItems = this.generateReelItems(this.currentCase, drop, totalReelCount, winIndex);

      const laneEl = document.createElement('div');
      laneEl.className = 'roulette-reel-lane';

      const needleEl = document.createElement('div');
      needleEl.className = 'roulette-lane-needle';
      needleEl.innerHTML = '<div class="lane-needle-top"></div><div class="lane-needle-bottom"></div>';

      const stripEl = document.createElement('div');
      stripEl.className = 'roulette-lane-strip';

      reelItems.forEach((it, idx) => {
        const itemCard = document.createElement('div');
        itemCard.className = `roulette-item-card ${it.rarity || 'milspec'}`;
        itemCard.style.setProperty('--rarity-color', it.rarity_color || '#4b69ff');

        const cleanName = (it.name || '').replace(/★\s*/g, '');
        const img = it.image || './assets/images/boykisser_placeholder.svg';

        itemCard.innerHTML = `
          <div class="roulette-item-img">
            <img src="${img}" alt="${cleanName}" onerror="this.onerror=null; this.src='./assets/images/boykisser_avatar.svg';" />
          </div>
          <div class="roulette-item-name">${cleanName}</div>
          <div class="roulette-item-price">${AppState.formatRubles(it.price)}</div>
        `;
        stripEl.appendChild(itemCard);
      });

      laneEl.appendChild(needleEl);
      laneEl.appendChild(stripEl);
      reelsWrapper.appendChild(laneEl);

      reelInstances.push({
        laneEl,
        stripEl,
        winIndex,
        drop
      });
    }

    if (isFast) {
      setTimeout(() => {
        wonDrops.forEach(d => {
          if (!this.isDemo) {
            window.appState.addItem(d);
            window.liveFeed && window.liveFeed.pushUserDrop(d);
          }
        });
        window.sounds.playDropWin(wonDrops[0].rarity);
        this.isSpinning = false;
        onComplete && onComplete(wonDrops);
      }, 350);
      return;
    }

    // Full horizontal physics roll
    const itemWidth = 170; // 150 card + 20 margin
    const reelWidth = containerEl.clientWidth || 960;
    const centerOffset = reelWidth / 2 - itemWidth / 2;

    const spinDuration = 5200; // ms
    const startTime = performance.now();

    const randomStopOffset = (Math.random() * 0.7 - 0.35) * itemWidth;

    let lastTickIndex = -1;

    reelInstances.forEach(inst => {
      const targetTranslate = -(inst.winIndex * itemWidth - centerOffset + randomStopOffset);
      inst.targetTranslate = targetTranslate;

      inst.stripEl.style.transition = `transform ${spinDuration}ms cubic-bezier(0.12, 0.88, 0.22, 1)`;
      inst.stripEl.style.transform = `translateX(${targetTranslate}px)`;
    });

    // Sound ticks loop
    const tickInterval = setInterval(() => {
      const elapsed = performance.now() - startTime;
      if (elapsed >= spinDuration) {
        clearInterval(tickInterval);
        return;
      }

      const progress = elapsed / spinDuration;
      const currentItem = Math.floor(progress * 46);
      if (currentItem !== lastTickIndex && progress < 0.95) {
        lastTickIndex = currentItem;
        window.sounds.playTick();
      }
    }, 60);

    setTimeout(() => {
      clearInterval(tickInterval);
      wonDrops.forEach(d => {
        if (!this.isDemo) {
          window.appState.addItem(d);
          window.liveFeed && window.liveFeed.pushUserDrop(d);
        }
      });

      const highestRarity = wonDrops.some(d => d.rarity === 'rare')
        ? 'rare'
        : wonDrops.some(d => d.rarity === 'covert')
        ? 'covert'
        : wonDrops[0].rarity;

      window.sounds.playDropWin(highestRarity);
      this.isSpinning = false;
      onComplete && onComplete(wonDrops);
    }, spinDuration + 150);
  }
}

window.rouletteEngine = new RouletteEngine();
