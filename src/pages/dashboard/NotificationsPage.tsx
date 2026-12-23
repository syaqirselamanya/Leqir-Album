import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useCommerceStore } from '../../store/commerceStore';
import { formatMalaysiaDateTime } from '../../features/commerce/entitlementEngine';

export function NotificationsPage() {
  const { me, markNotificationRead, markAllNotificationsRead } = useCommerceStore();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const items = (me?.notifications ?? []).filter((n) => (filter === 'unread' ? !n.read : true));
  const unreadCount = (me?.notifications ?? []).filter((n) => !n.read).length;

  return (
    <div className="max-w-4xl space-y-8">
      <div className="pb-8 border-b border-[#E8E0D6] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">Studio Alerts</p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">Notifications</h1>
        </div>
        <div className="flex items-center gap-3 self-start sm:self-auto">
          <div className="inline-flex border border-[#E8E0D6] bg-white p-1">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 text-xs cursor-pointer ${
                filter === 'all' ? 'bg-[#292826] text-white' : 'text-[#66615A]'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1.5 text-xs cursor-pointer ${
                filter === 'unread' ? 'bg-[#292826] text-white' : 'text-[#66615A]'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllNotificationsRead()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E8E0D6] bg-white text-xs text-[#292826] hover:border-[#292826] cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all read
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="bg-white border border-[#E8E0D6] p-12 text-center">
          <Bell className="w-7 h-7 text-[#8B7355] mx-auto mb-3" strokeWidth={1.4} />
          <p className="font-serif text-2xl text-[#292826] mb-1">All caught up</p>
          <p className="text-xs text-[#66615A]">
            Payment receipts, subscription renewal notices, quota alerts, and AI credit updates
            will appear here.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#E8E0D6] divide-y divide-[#E8E0D6]">
          {items.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                n.read ? 'bg-white' : 'bg-[#FAF7F2]'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {!n.read && <span className="w-2 h-2 bg-[#8B7355] inline-block" />}
                  <p className="text-sm font-medium text-[#292826]">{n.title}</p>
                </div>
                <p className="text-xs text-[#66615A] leading-relaxed">{n.message}</p>
                <p className="font-mono text-[11px] text-[#66615A]">
                  {formatMalaysiaDateTime(n.createdAt)} · {n.category.replace(/_/g, ' ')}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {n.actionUrl && (
                  <Link
                    to={n.actionUrl}
                    onClick={() => void markNotificationRead(n.id)}
                    className="text-xs underline underline-offset-4 text-[#292826]"
                  >
                    Open
                  </Link>
                )}
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => void markNotificationRead(n.id)}
                    className="text-xs text-[#66615A] hover:text-[#292826] cursor-pointer"
                  >
                    Mark read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
