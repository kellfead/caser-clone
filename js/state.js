// Application State Management (Balance, Inventory, Stats)
class AppState {
  constructor() {
    this.BALANCE_KEY = 'caser_virtual_balance';
    this.INVENTORY_KEY = 'caser_user_inventory';
    this.STATS_KEY = 'caser_user_stats';
    this.FAST_SPIN_KEY = 'caser_fast_spin';

    this.listeners = [];

    // Load initial balance (default 50,000 ₽ if new)
    const savedBal = localStorage.getItem(this.BALANCE_KEY);
    this.balance = savedBal !== null ? Math.max(0, parseFloat(savedBal)) : 50000;

    // Load inventory
    try {
      this.inventory = JSON.parse(localStorage.getItem(this.INVENTORY_KEY)) || [];
    } catch {
      this.inventory = [];
    }

    // Load stats
    try {
      this.stats = JSON.parse(localStorage.getItem(this.STATS_KEY)) || {
        casesOpened: 0,
        totalSpent: 0,
        totalWon: 0,
        upgradesWon: 0,
        upgradesLost: 0
      };
    } catch {
      this.stats = { casesOpened: 0, totalSpent: 0, totalWon: 0, upgradesWon: 0, upgradesLost: 0 };
    }

    this.fastSpin = localStorage.getItem(this.FAST_SPIN_KEY) === 'true';
  }

  subscribe(listener) {
    this.listeners.push(listener);
    listener(this);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  notify() {
    this.listeners.forEach(l => l(this));
  }

  save() {
    localStorage.setItem(this.BALANCE_KEY, this.balance.toString());
    localStorage.setItem(this.INVENTORY_KEY, JSON.stringify(this.inventory));
    localStorage.setItem(this.STATS_KEY, JSON.stringify(this.stats));
    localStorage.setItem(this.FAST_SPIN_KEY, this.fastSpin.toString());
    this.notify();
  }

  // --- Balance Operations ---
  getBalance() {
    return this.balance;
  }

  addBalance(amount) {
    const val = Math.max(0, parseFloat(amount) || 0);
    this.balance += val;
    this.save();
    window.sounds && window.sounds.playCoins();
    return this.balance;
  }

  deductBalance(amount) {
    const val = Math.max(0, parseFloat(amount) || 0);
    if (this.balance < val) return false;
    this.balance -= val;
    this.stats.totalSpent += val;
    this.save();
    return true;
  }

  resetBalance(toAmount = 50000) {
    this.balance = Math.max(0, parseFloat(toAmount) || 0);
    this.save();
    window.sounds && window.sounds.playCoins();
  }

  // --- Inventory Operations ---
  getInventory() {
    return this.inventory;
  }

  addItem(item) {
    const instance = {
      ...item,
      instanceId: 'item_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
      obtainedAt: new Date().toISOString()
    };
    this.inventory.unshift(instance);
    this.stats.totalWon += (instance.price || 0);
    this.save();
    return instance;
  }

  removeItem(instanceId) {
    this.inventory = this.inventory.filter(it => it.instanceId !== instanceId);
    this.save();
  }

  sellItem(instanceId) {
    const item = this.inventory.find(it => it.instanceId === instanceId);
    if (!item) return 0;
    const price = item.price || 0;
    this.removeItem(instanceId);
    this.addBalance(price);
    return price;
  }

  sellAll() {
    const total = this.getInventoryValue();
    this.inventory = [];
    this.addBalance(total);
    return total;
  }

  getInventoryValue() {
    return this.inventory.reduce((sum, it) => sum + (it.price || 0), 0);
  }

  toggleFastSpin() {
    this.fastSpin = !this.fastSpin;
    this.save();
    return this.fastSpin;
  }

  recordCaseOpen(spent, count = 1) {
    this.stats.casesOpened += count;
    this.save();
  }

  recordUpgrade(won, stake, targetPrice) {
    if (won) {
      this.stats.upgradesWon++;
    } else {
      this.stats.upgradesLost++;
    }
    this.save();
  }

  static formatRubles(val) {
    const num = Math.round(Number(val) || 0);
    return num.toLocaleString('ru-RU') + ' ₽';
  }
}

window.appState = new AppState();
