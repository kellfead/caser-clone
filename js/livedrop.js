// Live Drops Ticker (Left Sidebar)
class LiveDropFeed {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.items = [];
    this.maxItems = 35;
    this.nicknames = [
      'kellfead', 'boykisser~ :3', 'nya_master', 'femboy_cat', 'fluffy_paws',
      'cutie_fox', 'uwu_sniper', 'neon_kitten', 'kawaii_cs', 'sakura_paw',
      'blushing_boy', 'fox_sempai', 'pink_gamer', 'nyan_cs2', 'meow_clutch',
      's1mple_fan', 'm0NESY_peek', 'b1t_headshot', 'ropz_lurk', 'zywoo_clutch'
    ];
  }

  init() {
    if (!this.container) return;

    const pool = this.getRandomDropPool();
    for (let i = 0; i < 16; i++) {
      const randomItem = pool[Math.floor(Math.random() * pool.length)];
      if (randomItem) {
        this.addDrop(randomItem, this.getRandomNick(), false);
      }
    }

    this.scheduleNextDrop();
  }

  getRandomDropPool() {
    if (window.UPGRADE_SKINS && window.UPGRADE_SKINS.length > 0) {
      return window.UPGRADE_SKINS;
    }
    return [
      { name: 'AK-47 | Head Shot', weapon: 'AK-47', skin: 'Head Shot', rarity: 'covert', rarity_color: '#eb4b4b', price: 12500, image: '' },
      { name: 'AWP | Hyper Beast', weapon: 'AWP', skin: 'Hyper Beast', rarity: 'classified', rarity_color: '#d32ce6', price: 4800, image: '' },
      { name: 'M4A4 | The Emperor', weapon: 'M4A4', skin: 'The Emperor', rarity: 'covert', rarity_color: '#eb4b4b', price: 9200, image: '' },
      { name: '★ Karambit | Fade', weapon: '★ Karambit', skin: 'Fade', rarity: 'rare', rarity_color: '#ffd700', price: 145000, image: '' },
      { name: 'USP-S | Printstream', weapon: 'USP-S', skin: 'Printstream', rarity: 'covert', rarity_color: '#eb4b4b', price: 11000, image: '' }
    ];
  }

  getRandomNick() {
    return this.nicknames[Math.floor(Math.random() * this.nicknames.length)];
  }

  addDrop(item, nickname, isUser = false) {
    if (!this.container) return;

    const el = document.createElement('div');
    el.className = `sidebar-drop-card ${item.rarity || 'milspec'} ${isUser ? 'is-user' : ''}`;
    el.style.setProperty('--rarity-color', item.rarity_color || '#4b69ff');

    const imageSrc = item.image || './assets/images/boykisser_placeholder.svg';
    const weaponName = (item.weapon || item.name.split(' | ')[0] || 'CS2').replace(/★\s*/g, '★ ');
    const skinName = item.skin || (item.name.includes(' | ') ? item.name.split(' | ')[1] : item.name);

    el.innerHTML = `
      <div class="drop-card-thumb">
        <img src="${imageSrc}" alt="${skinName}" loading="lazy" onerror="this.onerror=null; this.src='./assets/images/boykisser_avatar.svg';" />
      </div>
      <div class="drop-card-meta">
        <div class="drop-card-weapon" title="${item.name}">${weaponName}</div>
        <div class="drop-card-skin">${skinName}</div>
        <div class="drop-card-user">${isUser ? 'ВЫ ♥' : nickname}</div>
      </div>
    `;

    this.container.prepend(el);

    while (this.container.children.length > this.maxItems) {
      this.container.removeChild(this.container.lastChild);
    }
  }

  pushUserDrop(item) {
    this.addDrop(item, 'ВЫ', true);
  }

  scheduleNextDrop() {
    const delay = Math.random() * 2600 + 1400; // 1.4 - 4.0 sec
    setTimeout(() => {
      const pool = this.getRandomDropPool();
      if (pool.length > 0) {
        const item = pool[Math.floor(Math.random() * pool.length)];
        this.addDrop(item, this.getRandomNick(), false);
      }
      this.scheduleNextDrop();
    }, delay);
  }
}

window.LiveDropFeed = LiveDropFeed;
