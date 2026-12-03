import React, { useMemo, useState } from 'react';
import { ChevronRight, LayoutGrid, List, Search } from 'lucide-react';
import {
  formatINR,
  type DirectoryFlatItem,
  type Flat,
  type MaintenanceBill,
  type Wing,
} from '../types/society';
import type { FlatsQuickFilter } from './DashboardView';
import { useLanguage } from '../i18n/LanguageContext';
import { getOccupancyLabel } from '../i18n/translations';

interface FlatsViewProps {
  isAdmin: boolean;
  flats: Flat[];
  directoryItems: DirectoryFlatItem[];
  myFlat: Flat | null;
  bills: MaintenanceBill[];
  currentMonth: string;
  initialFilter: FlatsQuickFilter;
  onSelectFlat: (flat: Flat) => void;
}

export const FlatsView: React.FC<FlatsViewProps> = ({
  isAdmin,
  flats,
  directoryItems,
  myFlat,
  bills,
  currentMonth,
  initialFilter,
  onSelectFlat,
}) => {
  const { lang, t } = useLanguage();
  const [filter, setFilter] = useState<FlatsQuickFilter>(initialFilter);
  const [wingFilter, setWingFilter] = useState<'ALL' | Wing>('ALL');
  const [bhkFilter, setBhkFilter] = useState<'ALL' | '1 BHK' | '2 BHK'>('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');

  React.useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  const billByFlat = useMemo(() => {
    const map = new Map<string, MaintenanceBill>();
    bills
      .filter((b) => b.billingMonth === currentMonth)
      .forEach((b) => map.set(b.flatId, b));
    return map;
  }, [bills, currentMonth]);

  const unifiedItems = useMemo(() => {
    if (isAdmin) {
      return flats.map((f) => ({
        flatNumber: f.flatNumber,
        wing: f.wing,
        floor: f.floor,
        bhkType: f.bhkType,
        occupancyStatus: f.occupancyStatus,
        ownerName: f.ownerName,
        tenantName: f.tenantName,
        parkingSlot: f.parkingSlot,
        monthlyMaintenance: f.monthlyMaintenance,
        vehicleNumbers: f.vehicleNumbers,
        fullFlat: f as Flat | null,
      }));
    }
    return directoryItems.map((d) => ({
      ...d,
      monthlyMaintenance: myFlat && myFlat.flatNumber === d.flatNumber ? myFlat.monthlyMaintenance : 0,
      vehicleNumbers: myFlat && myFlat.flatNumber === d.flatNumber ? myFlat.vehicleNumbers : [],
      fullFlat: myFlat && myFlat.flatNumber === d.flatNumber ? myFlat : null,
    }));
  }, [isAdmin, flats, directoryItems, myFlat]);

  const counts = useMemo(() => {
    let owner = 0;
    let rented = 0;
    let empty = 0;
    let dues = 0;
    unifiedItems.forEach((f) => {
      if (f.occupancyStatus === 'owner_occupied') owner++;
      else if (f.occupancyStatus === 'rented') rented++;
      else empty++;
      if (isAdmin) {
        const bill = billByFlat.get(f.flatNumber);
        if (bill && bill.status !== 'paid') dues++;
      }
    });
    return { all: unifiedItems.length, owner, rented, empty, dues };
  }, [unifiedItems, isAdmin, billByFlat]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedItems.filter((f) => {
      if (wingFilter !== 'ALL' && f.wing !== wingFilter) return false;
      if (bhkFilter !== 'ALL' && f.bhkType !== bhkFilter) return false;
      if (filter === 'owner_occupied' && f.occupancyStatus !== 'owner_occupied') return false;
      if (filter === 'rented' && f.occupancyStatus !== 'rented') return false;
      if (filter === 'empty' && f.occupancyStatus !== 'empty') return false;
      if (filter === 'dues' && isAdmin) {
        const b = billByFlat.get(f.flatNumber);
        if (!b || b.status === 'paid') return false;
      }
      if (!q) return true;
      return (
        f.flatNumber.toLowerCase().includes(q) ||
        f.ownerName.toLowerCase().includes(q) ||
        f.tenantName.toLowerCase().includes(q) ||
        f.parkingSlot.toLowerCase().includes(q) ||
        f.vehicleNumbers.some((v) => v.toLowerCase().includes(q))
      );
    });
  }, [unifiedItems, wingFilter, bhkFilter, filter, search, isAdmin, billByFlat]);

  const wingsToRender = wingFilter === 'ALL' ? (['A1', 'A2'] as const) : ([wingFilter] as const);
  const floorsDesc = [7, 6, 5, 4, 3, 2, 1];

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            {isAdmin ? t('flatsLedgerTitle') : t('flatsDirectoryTitle')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 tabular-nums">
            {counts.owner} {t('filterOwner')} · {counts.rented} {t('filterRented')} ·{' '}
            {counts.empty} {t('filterEmpty')}
            {isAdmin
              ? ` · ${counts.dues} ${t('monthDuesPending')}`
              : ` · ${t('privateHiddenHint')}`}
          </p>
        </div>

        {/* View Mode Switcher */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex p-1 bg-slate-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'grid' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{t('floorMapView')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>{t('directoryView')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Search + Wing + BHK + Occupancy Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchFlatsPlaceholder')}
              className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]/25 focus:border-[#0F4C45]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { id: 'ALL', label: t('allWings') },
                  { id: 'A1', label: t('wingA1') },
                  { id: 'A2', label: t('wingA2') },
                ] as const
              ).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWingFilter(w.id)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    wingFilter === w.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>

            <div className="inline-flex p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { id: 'ALL', label: t('allBhk') },
                  { id: '1 BHK', label: '1 BHK' },
                  { id: '2 BHK', label: '2 BHK' },
                ] as const
              ).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBhkFilter(b.id)}
                  className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    bhkFilter === b.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Interactive Occupancy Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'all', label: `${t('filterAll')} (${counts.all})` },
              { id: 'owner_occupied', label: `${t('filterOwner')} (${counts.owner})` },
              { id: 'rented', label: `${t('filterRented')} (${counts.rented})` },
              { id: 'empty', label: `${t('filterEmpty')} (${counts.empty})` },
              ...(isAdmin
                ? [{ id: 'dues' as const, label: `${t('filterDuesPending')} (${counts.dues})` }]
                : []),
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-[#0F4C45] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty Filter Result */}
      {filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <p className="text-sm font-medium text-slate-900">{t('noFlatsMatch')}</p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setWingFilter('ALL');
              setBhkFilter('ALL');
              setSearch('');
            }}
            className="mt-3 min-h-[40px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            {t('resetFilters')}
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        /* Floor-by-Floor Architectural Matrix View */
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {wingsToRender.map((wing) => {
            const wingFlats = filteredItems.filter((f) => f.wing === wing);
            if (wingFlats.length === 0) return null;
            return (
              <div
                key={wing}
                className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 gap-2">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    {t('wing')} {wing} · {t('floors7Label')}
                  </h2>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {wingFlats.length} {t('flatsWord')} · {t('bhkLegend')}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {floorsDesc.map((floor) => {
                    const rowFlats = wingFlats
                      .filter((f) => f.floor === floor)
                      .sort((a, b) => a.flatNumber.localeCompare(b.flatNumber));
                    if (rowFlats.length === 0) return null;
                    return (
                      <div key={floor} className="flex items-stretch gap-2">
                        <div className="w-7 shrink-0 flex items-center justify-center text-[11px] font-mono font-semibold text-slate-400">
                          F{floor}
                        </div>
                        <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {rowFlats.map((item) => {
                            const bill = isAdmin ? billByFlat.get(item.flatNumber) : undefined;
                            const isDue = bill && bill.status !== 'paid';
                            const isOwnFlat = !isAdmin && myFlat?.flatNumber === item.flatNumber;
                            const isClickable = Boolean(item.fullFlat);

                            const surfaceClass = isOwnFlat
                              ? 'bg-[#E8F1EF] border-[#0F4C45] hover:border-[#0A3732]'
                              : item.occupancyStatus === 'empty'
                              ? 'bg-slate-50 border-slate-200 hover:border-slate-400'
                              : item.occupancyStatus === 'rented'
                              ? 'bg-amber-50/50 border-amber-200/90 hover:border-amber-400'
                              : 'bg-white border-slate-200 hover:border-[#0F4C45]';

                            const content = (
                              <>
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-mono text-xs font-bold text-slate-900">
                                    {item.flatNumber}
                                  </span>
                                  {isAdmin ? (
                                    <span
                                      className={`text-[10px] font-semibold ${
                                        isDue ? 'text-red-700' : 'text-emerald-700'
                                      }`}
                                    >
                                      {isDue ? t('statusDue') : t('statusPaid')}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-medium text-slate-500">
                                      {isOwnFlat ? t('youLabel') : item.bhkType}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1">
                                  <p className="text-xs font-medium text-slate-800 truncate">
                                    {item.ownerName.split(' ')[0]}
                                  </p>
                                  <p
                                    className={`text-[11px] truncate ${
                                      item.occupancyStatus === 'rented'
                                        ? 'text-amber-800'
                                        : item.occupancyStatus === 'empty'
                                        ? 'text-slate-500'
                                        : 'text-emerald-800'
                                    }`}
                                  >
                                    {getOccupancyLabel(item.occupancyStatus, lang)} ·{' '}
                                    {item.bhkType === '1 BHK' ? '1B' : '2B'}
                                  </p>
                                </div>
                              </>
                            );

                            return isClickable ? (
                              <button
                                key={item.flatNumber}
                                type="button"
                                onClick={() => item.fullFlat && onSelectFlat(item.fullFlat)}
                                className={`text-left p-2.5 rounded-xl border transition-colors min-h-[78px] flex flex-col justify-between cursor-pointer ${surfaceClass}`}
                              >
                                {content}
                              </button>
                            ) : (
                              <div
                                key={item.flatNumber}
                                className={`text-left p-2.5 rounded-xl border min-h-[78px] flex flex-col justify-between ${surfaceClass}`}
                              >
                                {content}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* High-Density Directory List View */
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="divide-y divide-slate-100">
            {[...filteredItems]
              .sort((a, b) => a.flatNumber.localeCompare(b.flatNumber))
              .map((item) => {
                const bill = isAdmin ? billByFlat.get(item.flatNumber) : undefined;
                const isOwnFlat = !isAdmin && myFlat?.flatNumber === item.flatNumber;
                const isClickable = Boolean(item.fullFlat);

                const rowInner = (
                  <>
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-16 shrink-0">
                        <p className="font-mono text-sm font-bold text-slate-900">
                          {item.flatNumber}
                        </p>
                        <p className="text-[11px] text-slate-500">{item.bhkType}</p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.ownerName}
                          {isOwnFlat ? ` ${t('yourFlatSuffix')}` : ''}
                        </p>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          <span
                            className={
                              item.occupancyStatus === 'rented'
                                ? 'text-amber-800 font-medium'
                                : item.occupancyStatus === 'empty'
                                ? 'text-slate-600 font-medium'
                                : 'text-emerald-800 font-medium'
                            }
                          >
                            {getOccupancyLabel(item.occupancyStatus, lang)}
                          </span>
                          {item.occupancyStatus === 'rented' && item.tenantName
                            ? ` · ${t('tenantLabel')}: ${item.tenantName}`
                            : ''}
                          {item.parkingSlot ? ` · ${t('parkingLabel')} ${item.parkingSlot}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {isAdmin && (
                        <div className="text-right hidden sm:block">
                          <p className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                            {formatINR(item.monthlyMaintenance)}/mo
                          </p>
                          {bill && (
                            <p
                              className={`text-[11px] font-medium ${
                                bill.status === 'paid'
                                  ? 'text-emerald-700'
                                  : bill.status === 'pending_verification'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {bill.status === 'paid'
                                ? t('maintPaid')
                                : bill.status === 'pending_verification'
                                ? t('verifyUtr')
                                : t('maintDue')}
                            </p>
                          )}
                        </div>
                      )}
                      {isClickable && <ChevronRight className="w-4 h-4 text-slate-400" />}
                    </div>
                  </>
                );

                return isClickable ? (
                  <button
                    key={item.flatNumber}
                    type="button"
                    onClick={() => item.fullFlat && onSelectFlat(item.fullFlat)}
                    className={`w-full text-left px-4 sm:px-5 py-3.5 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                      isOwnFlat ? 'bg-[#E8F1EF]/50' : ''
                    }`}
                  >
                    {rowInner}
                  </button>
                ) : (
                  <div
                    key={item.flatNumber}
                    className="w-full text-left px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3"
                  >
                    {rowInner}
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
};
