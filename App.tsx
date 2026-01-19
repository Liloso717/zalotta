
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ShoppingBag, Package, Trophy, ArrowRightLeft, Loader2, Wallet, X, MessageSquare, Send, CheckCircle2, Info, Briefcase } from 'lucide-react';
import { CreatorCoin, Pack, UserStats, Rarity, CreatorProfile, PackDraft, TradeOffer, LotteryTicket, LeaderboardCategory } from './types';
import { CREATORS, INITIAL_LEADERBOARD, getCreatorProfile, TICKER_ITEMS, RARITY_CONFIG, INITIAL_QUESTS } from './constants';
import { generatePackRevealText, createBiggsChat } from './services/geminiService';
import { Chat, GenerateContentResponse } from '@google/genai';
import { LOTTERY_PRICE, PACKS_PRICE_USD, ZORA_PRICE_USD, SimpleTooltip, formatUSD } from './components/Shared';
import { MarketTab, VaultTab, CurateTab, SwapTab, LeaderboardTab } from './components/Tabs';
import { ViewingPackModal, LottoConfirmationModal, TradingPackModal, ActiveLotteryModal, RecycleModal, OpeningPackModal, RevealDataModal, WalletHubModal, SelectedCoinModal, RedeemCoinModal, PackPurchaseConfirmationModal } from './components/GameModals';

const INITIAL_BALANCE = 5000;

export const App: React.FC = () => {
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [activeTab, setActiveTab] = useState<'market' | 'vault' | 'curate' | 'swap' | 'rankings'>('market');
  const [currency, setCurrency] = useState(INITIAL_BALANCE);
  const [zoraBalance, setZoraBalance] = useState(0.5);
  const [vault, setVault] = useState<{ packs: Pack[]; coins: CreatorCoin[]; tickets: LotteryTicket[] }>({
    packs: [],
    coins: [],
    tickets: []
  });

  // UI States
  const [showTips, setShowTips] = useState(true);
  const [showWalletHub, setShowWalletHub] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [lottoSearchTerm, setLottoSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'price_desc' | 'rarity'>('newest');
  const [vaultSubTab, setVaultSubTab] = useState<'inventory' | 'trades'>('inventory');
  const [leaderboardCat, setLeaderboardCat] = useState<LeaderboardCategory>('Global');

  // Modal States
  const [viewingPack, setViewingPack] = useState<Pack | null>(null);
  const [confirmingPurchase, setConfirmingPurchase] = useState<Pack | null>(null);
  const [lottoConfirmation, setLottoConfirmation] = useState<{ creator: CreatorCoin | null; quantity: number; cost: number } | null>(null);
  const [tradingPack, setTradingPack] = useState<any>(null);
  const [tradeQuantity, setTradeQuantity] = useState(1);
  const [activeLottery, setActiveLottery] = useState<LotteryTicket | null>(null);
  const [packToRecycle, setPackToRecycle] = useState<Pack | null>(null);
  const [isOpeningPack, setIsOpeningPack] = useState(false);
  const [packRipAnimation, setPackRipAnimation] = useState(false);
  const [revealData, setRevealData] = useState<any>(null);
  const [selectedCoinForAction, setSelectedCoinForAction] = useState<CreatorCoin | null>(null);
  const [coinToRedeem, setCoinToRedeem] = useState<CreatorCoin | null>(null);

  // Biggs Chat
  const [isBiggsOpen, setIsBiggsOpen] = useState(false);
  const [biggsInput, setBiggsInput] = useState('');
  const [biggsMessages, setBiggsMessages] = useState<{ role: 'user' | 'model'; text: string }[]>([]);
  const [isBiggsTyping, setIsBiggsTyping] = useState(false);
  const chatRef = useRef<Chat | null>(null);

  // Curate State
  const [packDraft, setPackDraft] = useState<PackDraft>({
    name: '',
    price: 500,
    rarity: 'Epic',
    category: 'Alpha',
    selectedCoins: []
  });

  // Marketplace Data
  const [marketPacks, setMarketPacks] = useState<Pack[]>([]);
  const [lotteryQuantities, setLotteryQuantities] = useState<Record<string, number>>({});
  const [tradeOffers, setTradeOffers] = useState<TradeOffer[]>([]);
  const [lastDailyClaim, setLastDailyClaim] = useState<number>(0);

  useEffect(() => {
    // Generate some initial market packs
    const initialPacks: Pack[] = CREATORS.map((c, i) => ({
      id: `p-${i}`,
      name: `${c.name} Alpha ${i + 1}`,
      curatorName: c.name,
      price: RARITY_CONFIG[c.rarity].price,
      image: `https://picsum.photos/seed/pack${i}/400/600`,
      isOpen: false,
      rarity: c.rarity,
      createdAt: Date.now() - (i * 3600000),
      category: 'Strategic',
      holders: Math.floor(Math.random() * 50) + 10,
      volume: Math.floor(Math.random() * 5000) + 1000,
      burnCount: Math.floor(Math.random() * 5),
      contents: CREATORS.slice(0, 3) // Example contents
    }));
    setMarketPacks(initialPacks);

    // Initial message from Biggs
    setBiggsMessages([{ role: 'model', text: "Yo! Biggs here. $PACKS are pumping on Zora. What's your strategy today? I can help you flip, burn, or curate." }]);
  }, []);

  const connectWallet = () => {
    setIsConnecting(true);
    // Simulate a more realistic connection sequence
    setTimeout(() => {
      setIsConnected(true);
      setIsConnecting(false);
    }, 2000);
  };

  const buyPack = (pack: Pack) => {
    if (currency < pack.price) {
      alert("Insufficient $PACKS! Recycle some assets or complete quests.");
      return;
    }
    // Create a unique instance for the user's vault
    const boughtPack: Pack = { 
        ...pack, 
        id: `${pack.id}-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        createdAt: Date.now() 
    };
    setCurrency(prev => prev - pack.price);
    setVault(prev => ({ ...prev, packs: [boughtPack, ...prev.packs] }));
    setConfirmingPurchase(null);
    setViewingPack(null);
  };

  const buyLottery = (creator: CreatorCoin) => {
    const qty = lotteryQuantities[creator.id] || 1;
    const cost = LOTTERY_PRICE * qty;
    setLottoConfirmation({ creator, quantity: qty, cost });
  };

  const executeLottoPurchase = () => {
    if (!lottoConfirmation) return;
    if (currency < lottoConfirmation.cost) {
      alert("Insufficient $PACKS!");
      return;
    }
    setCurrency(prev => prev - lottoConfirmation.cost);
    
    const newTickets: LotteryTicket[] = Array.from({ length: lottoConfirmation.quantity }).map(() => ({
      id: `lotto-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      isScratched: false,
      prize: lottoConfirmation.creator || undefined,
      cost: LOTTERY_PRICE
    }));

    setVault(prev => ({ ...prev, tickets: [...newTickets, ...prev.tickets] }));
    setLottoConfirmation(null);
    
    // Auto-navigate to vault to show the purchased tickets
    setActiveTab('vault');
    setVaultSubTab('inventory');
  };

  const handleDailyClaim = () => {
    setLastDailyClaim(Date.now());
    setCurrency(prev => prev + 500);

    // Create Daily Rewards Pack
    const dailyPack: Pack = {
      id: `daily-pack-${Date.now()}`,
      name: "Daily Protocol Allocation",
      curatorName: "Zalotta System",
      price: 0,
      image: `https://picsum.photos/seed/daily${Date.now()}/400/600`,
      isOpen: false,
      rarity: 'Common',
      createdAt: Date.now(),
      category: 'Reward',
      holders: 1,
      volume: 0,
      burnCount: 0,
      contents: [] // Random contents generated on open
    };

    // Create Daily Bonus Ticket
    const randomPrize = CREATORS[Math.floor(Math.random() * CREATORS.length)];
    const dailyTicket: LotteryTicket = {
      id: `daily-ticket-${Date.now()}`,
      isScratched: false,
      cost: 0,
      prize: randomPrize
    };

    setVault(prev => ({
      ...prev,
      packs: [dailyPack, ...prev.packs],
      tickets: [dailyTicket, ...prev.tickets]
    }));
  };

  const openPack = async (packId: string) => {
    const pack = vault.packs.find(p => p.id === packId);
    if (!pack) return;

    setIsOpeningPack(true);
    setTimeout(() => setPackRipAnimation(true), 500);

    // Simulate drawing coins
    const drawnCoins = Array.from({ length: 3 }).map(() => {
        // Simple random logic for demo
        const random = Math.random();
        // Give a slight chance for the curator of the pack
        return CREATORS[Math.floor(Math.random() * CREATORS.length)];
    });
    
    // Add unique IDs to coins
    const coinsWithIds = drawnCoins.map(c => ({
        ...c,
        id: `${c.id}-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`
    }));

    const hypeMessage = await generatePackRevealText(coinsWithIds.map(c => c.handle));

    setTimeout(() => {
      setVault(prev => ({
        ...prev,
        packs: prev.packs.filter(p => p.id !== packId),
        coins: [...prev.coins, ...coinsWithIds]
      }));
      setRevealData({
        coins: coinsWithIds,
        totalValue: coinsWithIds.reduce((sum, c) => sum + c.value, 0),
        message: hypeMessage
      });
      setIsOpeningPack(false);
      setPackRipAnimation(false);
    }, 2500);
  };

  const confirmRecycle = () => {
    if (!packToRecycle) return;
    const value = RARITY_CONFIG[packToRecycle.rarity].burnValue;
    setCurrency(prev => prev + value);
    setVault(prev => ({ ...prev, packs: prev.packs.filter(p => p.id !== packToRecycle.id) }));
    setPackToRecycle(null);
  };

  const confirmCoinRedemption = () => {
    if (!coinToRedeem) return;
    setCurrency(prev => prev + coinToRedeem.value);
    setVault(prev => ({ ...prev, coins: prev.coins.filter(c => c.id !== coinToRedeem.id) }));
    setCoinToRedeem(null);
    setSelectedCoinForAction(null);
  };

  const completeLottery = () => {
    if (!activeLottery) return;
    if (activeLottery.prize) {
        // Add prize with unique ID
      const prizeCoin = {
          ...activeLottery.prize,
          id: `${activeLottery.prize.id}-${Date.now()}`
      };
      setVault(prev => ({ ...prev, coins: [...prev.coins, prizeCoin] }));
    }
    setVault(prev => ({ ...prev, tickets: prev.tickets.filter(t => t.id !== activeLottery.id) }));
    setActiveLottery(null);
  };

  const handleBiggsChat = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!biggsInput.trim() || isBiggsTyping) return;

    const userText = biggsInput.trim();
    setBiggsInput('');
    setBiggsMessages(prev => [...prev, { role: 'user', text: userText }]);
    setIsBiggsTyping(true);

    try {
      if (!chatRef.current) {
        const context = `Balance: ${currency}, Vault: ${vault.packs.length} packs, ${vault.coins.length} coins. Current tab: ${activeTab}`;
        chatRef.current = createBiggsChat(context);
      }
      const response = await chatRef.current.sendMessage({ message: userText });
      setBiggsMessages(prev => [...prev, { role: 'model', text: response.text || "No alpha right now, check back later." }]);
    } catch (err) {
      setBiggsMessages(prev => [...prev, { role: 'model', text: "Protocol interference. Try again." }]);
    } finally {
      setIsBiggsTyping(false);
    }
  };

  const publishPack = () => {
    const newPack: Pack = {
      id: `curated-${Date.now()}`,
      name: packDraft.name,
      curatorName: 'You',
      price: packDraft.price,
      image: `https://picsum.photos/seed/curated${Date.now()}/400/600`,
      isOpen: false,
      rarity: packDraft.rarity,
      createdAt: Date.now(),
      category: packDraft.category,
      holders: 0,
      volume: 0,
      burnCount: 0,
      contents: packDraft.selectedCoins
    };
    setMarketPacks(prev => [newPack, ...prev]);
    setActiveTab('market');
    setPackDraft({ name: '', price: 500, rarity: 'Epic', category: 'Alpha', selectedCoins: [] });
  };

  // --- Derived State & Grouping Logic ---

  const stats: UserStats = useMemo(() => {
    const packsValue = vault.packs.reduce((sum, p) => sum + p.price, 0);
    const coinsValue = vault.coins.reduce((sum, c) => sum + c.value, 0);
    const totalValue = currency + packsValue + coinsValue;
    const invested = INITIAL_BALANCE;
    const pnl = totalValue - invested;
    return {
      packsBalance: currency,
      totalInvested: invested,
      totalValue,
      pnl,
      roi: (pnl / invested) * 100
    };
  }, [currency, vault]);

  // Consolidate identical packs
  const consolidatedPacks = useMemo(() => {
    const groups: Record<string, { pack: Pack; count: number; ids: string[] }> = {};
    vault.packs.forEach(p => {
      // Create a unique key based on name and rarity to group identical packs
      const key = `${p.name}-${p.rarity}`;
      if (!groups[key]) {
        groups[key] = { pack: p, count: 0, ids: [] };
      }
      groups[key].count++;
      groups[key].ids.push(p.id);
    });
    return Object.values(groups);
  }, [vault.packs]);

  // Consolidate identical coins (by original ID/handle)
  const consolidatedCoins = useMemo(() => {
    const groups: Record<string, { coin: CreatorCoin; count: number; ids: string[] }> = {};
    vault.coins.forEach(c => {
      // Use the handle as the grouping key, assuming handle represents the 'type' of coin
      const key = c.handle; 
      if (!groups[key]) {
        groups[key] = { coin: c, count: 0, ids: [] };
      }
      groups[key].count++;
      groups[key].ids.push(c.id);
    });
    return Object.values(groups);
  }, [vault.coins]);

  // Consolidate lottery tickets
  const groupedTickets = useMemo(() => {
    const groups: Record<string, { prize?: CreatorCoin; count: number; tickets: LotteryTicket[] }> = {};
    vault.tickets.forEach(t => {
      const key = t.prize ? t.prize.handle : 'mystery';
      if (!groups[key]) {
        groups[key] = { prize: t.prize, count: 0, tickets: [] };
      }
      groups[key].count++;
      groups[key].tickets.push(t);
    });
    return Object.values(groups);
  }, [vault.tickets]);

  const filteredPacks = useMemo(() => {
    return marketPacks
      .filter(p => p.name.toLowerCase().includes(searchTerm.toLowerCase()) || p.curatorName.toLowerCase().includes(searchTerm.toLowerCase()))
      .sort((a, b) => {
        if (sortBy === 'price_asc') return a.price - b.price;
        if (sortBy === 'price_desc') return b.price - a.price;
        if (sortBy === 'rarity') {
          const order: Rarity[] = ['Legendary', 'Ultra Rare', 'Epic', 'Rare', 'Common'];
          return order.indexOf(a.rarity) - order.indexOf(b.rarity);
        }
        return b.createdAt - a.createdAt;
      });
  }, [marketPacks, searchTerm, sortBy]);

  const filteredLottoCreators = useMemo(() => {
    return CREATORS.filter(c => c.handle.toLowerCase().includes(lottoSearchTerm.toLowerCase()));
  }, [lottoSearchTerm]);

  if (!isConnected) {
    return (
      <div className="fixed inset-0 z-[1000] bg-black flex flex-col items-center justify-center p-8 text-center">
        <div className="absolute inset-0 opacity-20 pointer-events-none">
          <div className="absolute top-1/4 left-1/4 w-64 h-64 bg-cyan-500 rounded-full blur-[100px] animate-pulse" />
          <div className="absolute bottom-1/4 right-1/4 w-64 h-64 bg-fuchsia-500 rounded-full blur-[100px] animate-pulse delay-700" />
        </div>
        <div className="relative z-10 max-w-md space-y-8 animate-scale-in">
          <div className="w-24 h-24 bg-white text-black rounded-[2.5rem] flex items-center justify-center mx-auto mb-8 shadow-[0_0_50px_rgba(255,255,255,0.3)]">
            <Package className="w-12 h-12" />
          </div>
          <h1 className="text-6xl font-black italic uppercase tracking-tighter leading-none mb-4">Zalotta</h1>
          <p className="text-white/40 text-sm font-bold uppercase tracking-[0.3em] mb-12">Creator-First Collectibles on Zora</p>
          <button 
            onClick={connectWallet}
            disabled={isConnecting}
            className="w-full py-6 bg-white text-black rounded-full font-black uppercase tracking-[0.4em] text-xs shadow-2xl active:scale-95 transition-all hover:bg-cyan-400 hover:text-white disabled:opacity-50 border-b-8 border-black flex items-center justify-center gap-2"
          >
            {isConnecting ? <><Loader2 className="w-4 h-4 animate-spin" /> INITIALIZING...</> : "INITIATE PROTOCOL"}
          </button>
          <div className="pt-8">
            <p className="text-[10px] text-white/20 font-black uppercase tracking-widest leading-relaxed">By connecting, you agree to the $PACKS settlement terms & Zora chain protocol.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen max-w-md mx-auto bg-black border-x border-white/5 relative flex flex-col">
      {/* Ticker */}
      <div className="h-10 glass-dark border-b border-white/5 flex items-center overflow-hidden sticky top-0 z-[100]">
        <div className="flex animate-ticker whitespace-nowrap">
          {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
            <div key={idx} className="flex items-center gap-2 px-6">
              <span className="text-[10px] font-black text-white/40">{item.label}</span>
              <span className="text-[10px] font-bold font-mono text-white">{item.price}</span>
              <span className={`text-[10px] font-bold font-mono ${item.up ? 'text-green-500' : 'text-red-500'}`}>{item.change}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Header */}
      <header className="p-6 flex items-center justify-between sticky top-10 z-[100] bg-black/80 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-white text-black rounded-2xl flex items-center justify-center font-black italic text-xl shadow-lg">Z</div>
          <span className="text-lg font-black italic uppercase tracking-tighter">Zalotta</span>
        </div>
        <div className="flex items-center gap-2">
           <button onClick={() => setShowWalletHub(true)} className="glass px-4 py-2.5 rounded-2xl flex items-center gap-3 border-cyan-500/20 active:scale-95 transition-all bg-white/5">
              <Wallet className="w-4 h-4 text-cyan-400" />
              <div className="flex flex-col items-start leading-none">
                <span className="text-[10px] font-black font-mono text-white">{currency} <span className="text-[8px]">$PACKS</span></span>
              </div>
           </button>
           <button onClick={() => setIsBiggsOpen(true)} className="p-3 glass rounded-2xl relative border-fuchsia-500/20 active:scale-95 transition-all bg-white/5">
              <MessageSquare className="w-4 h-4 text-fuchsia-400" />
              <span className="absolute top-2 right-2 w-2 h-2 bg-fuchsia-500 rounded-full animate-ping" />
           </button>
        </div>
      </header>

      {/* Content */}
      <main className="flex-1 p-6">
        {activeTab === 'market' && (
          <MarketTab 
            showTips={showTips} setShowTips={setShowTips}
            canClaimDaily={Date.now() - lastDailyClaim > 86400000}
            claimDaily={handleDailyClaim}
            lottoSearchTerm={lottoSearchTerm} setLottoSearchTerm={setLottoSearchTerm}
            filteredLottoCreators={filteredLottoCreators}
            lotteryQuantities={lotteryQuantities} setLotteryQuantities={setLotteryQuantities}
            buyLottery={buyLottery} openProfile={(name: string) => alert(`Profile: ${name}`)}
            searchTerm={searchTerm} setSearchTerm={setSearchTerm}
            sortBy={sortBy} setSortBy={setSortBy}
            filteredPacks={filteredPacks} setViewingPack={setViewingPack}
            setConfirmingPurchase={setConfirmingPurchase}
            getPackRoi={(id: any, rarity: any) => 25} // Mock ROI logic
          />
        )}
        {activeTab === 'vault' && (
          <VaultTab 
            vaultSubTab={vaultSubTab} setVaultSubTab={setVaultSubTab}
            totalVaultWorth={stats.totalValue} stats={stats}
            groupedTickets={groupedTickets}
            setActiveLottery={setActiveLottery}
            consolidatedPacks={consolidatedPacks}
            openPack={openPack} setTradingPack={setTradingPack}
            setPackToRecycle={setPackToRecycle}
            consolidatedCoins={consolidatedCoins}
            setSelectedCoinForAction={setSelectedCoinForAction}
            tradeOffers={tradeOffers} handleTradeAction={() => {}}
            vault={vault}
          />
        )}
        {activeTab === 'curate' && (
          <CurateTab 
            packDraft={packDraft} setPackDraft={setPackDraft}
            availableCurationCoins={vault.coins}
            publishPack={publishPack} setActiveTab={setActiveTab}
          />
        )}
        {activeTab === 'swap' && (
          <SwapTab 
            swapInput={0} setSwapInput={() => {}}
            swapDirection="packs-to-zora" setSwapDirection={() => {}}
            currency={currency} zoraBalance={zoraBalance}
            executeSwap={() => {}}
          />
        )}
        {activeTab === 'rankings' && (
          <LeaderboardTab 
            leaderboardCat={leaderboardCat} setLeaderboardCat={setLeaderboardCat}
            filteredLeaderboard={INITIAL_LEADERBOARD} openProfile={() => {}}
          />
        )}
      </main>

      {/* Nav */}
      <nav className="h-20 glass-dark border-t border-white/5 flex items-center justify-around sticky bottom-0 z-[100] px-4">
        {[
          { id: 'market', icon: <ShoppingBag className="w-5 h-5" />, label: 'Rip' },
          { id: 'vault', icon: <Package className="w-5 h-5" />, label: 'Vault' },
          { id: 'curate', icon: <Briefcase className="w-5 h-5" />, label: 'Studio' },
          { id: 'swap', icon: <ArrowRightLeft className="w-5 h-5" />, label: 'Settle' },
          { id: 'rankings', icon: <Trophy className="w-5 h-5" />, label: 'Ranks' }
        ].map((item) => (
          <button 
            key={item.id} 
            onClick={() => setActiveTab(item.id as any)}
            className={`flex flex-col items-center gap-1.5 transition-all duration-300 ${activeTab === item.id ? 'text-white scale-105' : 'text-white/30 hover:text-white/60'}`}
          >
            <div className={`p-2 rounded-xl transition-all duration-300 ${activeTab === item.id ? 'bg-white/10 shadow-[0_0_15px_rgba(255,255,255,0.05)]' : ''}`}>{item.icon}</div>
            <span className="text-[9px] font-black uppercase tracking-widest leading-none">{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Biggs Overlay */}
      {isBiggsOpen && (
        <div className="fixed inset-0 z-[500] bg-black/90 flex flex-col animate-slide-up backdrop-blur-sm">
           <header className="p-6 flex items-center justify-between border-b border-white/5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-fuchsia-600 rounded-2xl flex items-center justify-center shadow-lg"><MessageSquare className="w-5 h-5 text-white" /></div>
                <div>
                  <h3 className="text-[13px] font-black uppercase italic leading-none mb-1">Biggs AI</h3>
                  <span className="text-[8px] font-bold text-green-500 uppercase tracking-widest">Protocol Strategy Agent</span>
                </div>
              </div>
              <button onClick={() => setIsBiggsOpen(false)} className="p-2 glass rounded-xl hover:bg-white/10 transition-colors"><X className="w-5 h-5" /></button>
           </header>
           <div className="flex-1 overflow-y-auto p-6 space-y-4 no-scrollbar">
              {biggsMessages.map((m, i) => (
                <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} animate-scale-in`}>
                   <div className={`max-w-[80%] p-4 rounded-2xl text-xs font-bold leading-relaxed ${m.role === 'user' ? 'bg-white text-black' : 'glass border border-white/10 text-white'}`}>
                      {m.text}
                   </div>
                </div>
              ))}
              {isBiggsTyping && <div className="flex justify-start"><div className="glass px-4 py-2 rounded-xl text-[10px] font-black animate-pulse uppercase tracking-widest">Biggs is thinking...</div></div>}
           </div>
           <form onSubmit={handleBiggsChat} className="p-6 border-t border-white/5 flex gap-2 bg-black/50">
              <input 
                type="text" 
                placeholder="Ask for strategy alpha..." 
                value={biggsInput}
                onChange={(e) => setBiggsInput(e.target.value)}
                className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-xs font-bold focus:border-fuchsia-500 outline-none transition-all placeholder:text-white/20"
              />
              <button className="p-3 bg-fuchsia-600 rounded-xl active:scale-95 transition-all hover:bg-fuchsia-500"><Send className="w-5 h-5" /></button>
           </form>
        </div>
      )}

      {/* Modals */}
      {viewingPack && (
        <ViewingPackModal 
          viewingPack={viewingPack} setViewingPack={setViewingPack}
          openProfile={() => {}} getPackRoi={() => 25}
          buyPack={buyPack} setConfirmingPurchase={setConfirmingPurchase}
          sharePack={() => {}}
        />
      )}
      {confirmingPurchase && (
        <PackPurchaseConfirmationModal 
          confirmingPurchase={confirmingPurchase} 
          setConfirmingPurchase={setConfirmingPurchase} 
          buyPack={buyPack} 
        />
      )}
      {lottoConfirmation && (
        <LottoConfirmationModal 
          lottoConfirmation={lottoConfirmation} 
          setLottoConfirmation={setLottoConfirmation} 
          executeLottoPurchase={executeLottoPurchase} 
        />
      )}
      {activeLottery && (
        <ActiveLotteryModal 
          activeLottery={activeLottery} 
          setActiveLottery={setActiveLottery} 
          completeLottery={completeLottery} 
        />
      )}
      {isOpeningPack && <OpeningPackModal packRipAnimation={packRipAnimation} />}
      {revealData && <RevealDataModal revealData={revealData} setRevealData={setRevealData} />}
      {packToRecycle && <RecycleModal packToRecycle={packToRecycle} setPackToRecycle={setPackToRecycle} confirmRecycle={confirmRecycle} />}
      {showWalletHub && <WalletHubModal setShowWalletHub={setShowWalletHub} stats={stats} currency={currency} zoraBalance={zoraBalance} setActiveTab={setActiveTab} />}
      {selectedCoinForAction && <SelectedCoinModal selectedCoinForAction={selectedCoinForAction} setSelectedCoinForAction={setSelectedCoinForAction} setActiveTab={setActiveTab} setCoinToRedeem={setCoinToRedeem} />}
      {coinToRedeem && <RedeemCoinModal coinToRedeem={coinToRedeem} setCoinToRedeem={setCoinToRedeem} confirmCoinRedemption={confirmCoinRedemption} />}
      {tradingPack && <TradingPackModal tradingPack={tradingPack} setTradingPack={setTradingPack} tradeQuantity={tradeQuantity} setTradeQuantity={setTradeQuantity} proposeTrade={() => {}} />}
    </div>
  );
};
