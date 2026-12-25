import { LogOut, MapPin, Package, Search, Settings, Sparkles, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AuthView } from '../features/auth/AuthView';
import { CartPanel } from '../features/cart/CartPanel';
import { GenieChatPanel } from '../features/chat/GenieChatPanel';
import { DiscoveryView } from '../features/discovery/DiscoveryView';
import { OrdersView } from '../features/orders/OrdersView';
import { ProfileModal } from '../features/profile/ProfileModal';
import { useAuth } from '../hooks/useAuth';
import { useCart } from '../hooks/useCart';
import { useChat } from '../hooks/useChat';
import { useDiscovery } from '../hooks/useDiscovery';
import { useOrders } from '../hooks/useOrders';

type Tab = 'chat' | 'discover' | 'orders';

export function App() {
  const { user, loading, signup, login, logout, updateProfile } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>('chat');
  const [profileOpen, setProfileOpen] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );

  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => setIsOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const isAuthenticated = Boolean(user);
  const cartState = useCart(isAuthenticated);
  const ordersState = useOrders(isAuthenticated);
  const discoveryState = useDiscovery();

  const handleChatTurnComplete = useCallback(() => {
    void cartState.refreshCart();
    void ordersState.refreshOrders();
  }, [cartState, ordersState]);

  const chatState = useChat({
    onTurnComplete: handleChatTurnComplete,
    speakReplies,
  });

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50">
        <p className="text-sm font-medium text-stone-600">Loading Twiggy Genie...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthView onLogin={login} onSignup={signup} />;
  }

  const activeOrderCount = ordersState.orders.filter(
    (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED',
  ).length;

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <a
        href="#main-content"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white"
      >
        Skip to main content
      </a>

      {isOffline && (
        <div
          role="alert"
          className="flex items-center justify-center gap-2 bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
        >
          <WifiOff className="h-4 w-4" aria-hidden="true" />
          You appear to be offline. Reconnecting when network returns.
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight text-stone-900">Twiggy Genie</h1>
              <p className="flex items-center gap-1 text-xs text-stone-500">
                <MapPin className="h-3 w-3" aria-hidden="true" />
                {user.city} · {user.diet === 'nonveg' ? 'Non-veg' : user.diet}
                {user.allergens.length > 0 ? ` · No ${user.allergens.join(', ')}` : ''}
              </p>
            </div>
          </div>

          <nav aria-label="Primary" className="flex items-center gap-1 rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'chat'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-orange-600" aria-hidden="true" />
              Genie Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('discover')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'discover'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Discover
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'orders'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Package className="h-3.5 w-3.5" aria-hidden="true" />
              Orders
              {activeOrderCount > 0 && (
                <span className="rounded-full bg-orange-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {activeOrderCount}
                </span>
              )}
            </button>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{user.name}</span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Log out"
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50 hover:text-red-600"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          {activeTab === 'chat' && (
            <GenieChatPanel
              messages={chatState.messages}
              streaming={chatState.streaming}
              statusText={chatState.statusText}
              llmStatus={chatState.llmStatus}
              userCity={user.city}
              userDiet={user.diet}
              speakReplies={speakReplies}
              onToggleSpeak={() => setSpeakReplies((v) => !v)}
              onSend={chatState.sendMessage}
              onCancel={chatState.cancelStream}
              onReset={chatState.resetChat}
              onQuickAddToCart={(dishId, qty) => cartState.addItem(dishId, qty, 'add')}
            />
          )}

          {activeTab === 'discover' && (
            <DiscoveryView
              defaultCity={user.city}
              restaurants={discoveryState.restaurants}
              loading={discoveryState.loading}
              error={discoveryState.error}
              etaNote={discoveryState.etaNote}
              selectedMenu={discoveryState.selectedMenu}
              menuLoading={discoveryState.menuLoading}
              onSearch={discoveryState.search}
              onOpenMenu={discoveryState.openMenu}
              onCloseMenu={discoveryState.closeMenu}
              onAddToCart={(dishId) => cartState.addItem(dishId, 1, 'add')}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersView
              orders={ordersState.orders}
              loading={ordersState.loading}
              error={ordersState.error}
              onRefresh={ordersState.refreshOrders}
              onCancel={ordersState.cancel}
            />
          )}
        </div>

        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-20">
            <CartPanel
              cart={cartState.cart}
              loading={cartState.loading}
              error={cartState.error}
              preview={cartState.preview}
              onUpdateQty={(dishId, qty) => cartState.addItem(dishId, qty, 'set')}
              onClear={cartState.clear}
              onRequestPreview={cartState.requestPreview}
              onDismissPreview={() => cartState.setPreview(null)}
              onPlaceOrder={cartState.confirmAndPlaceOrder}
              onOrderPlaced={() => {
                void ordersState.refreshOrders();
                setActiveTab('orders');
              }}
            />
          </div>
        </div>
      </main>

      <ProfileModal
        open={profileOpen}
        user={user}
        onClose={() => setProfileOpen(false)}
        onSave={updateProfile}
      />
    </div>
  );
}
