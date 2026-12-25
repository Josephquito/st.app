import {
  Component,
  EventEmitter,
  HostListener,
  inject,
  Input,
  OnDestroy,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  StreamingAccountDTO,
  AccountProfileDTO,
  StreamingAccountsService,
  AccountListQuery,
  AccountFilter,
  ProfileAlert,
} from '../../services/streaming-accounts.service';
import { StatusPipe, getProfileDotColor } from '../../pipes/status.pipe';
import { StreamingLabelDTO } from '../../services/streaming-labels.service';
import { parseISODate, todayISO } from '../../utils/date.utils';
import { parseApiError } from '../../utils/error.utils';
import { ToastService } from '../toast/toast.service';

type ProfileAlertFilter = '' | ProfileAlert;

@Component({
  selector: 'app-accounts-table',
  standalone: true,
  imports: [CommonModule, FormsModule, StatusPipe],
  templateUrl: './accounts-table.component.html',
})
export class AccountsTableComponent implements OnDestroy {
  constructor(private api: StreamingAccountsService) {}
  private toast = inject(ToastService);

  /** Filas de la página actual (ya filtradas, ordenadas y paginadas por el servidor) */
  @Input() accounts: StreamingAccountDTO[] = [];
  @Input() loading = false;
  /** true solo la primera vez: se muestra el esqueleto; después se atenúa la tabla mientras recarga */
  @Input() firstLoad = true;
  @Input() canUpdate = false;
  @Input() canDelete = false;
  @Input() labels: StreamingLabelDTO[] = [];

  // Paginación (la maneja la página; aquí solo se muestra)
  @Input() total = 0;
  @Input() currentPage = 1;
  @Input() totalPages = 1;
  @Input() pageSize = 50;

  @Output() viewAccount = new EventEmitter<StreamingAccountDTO>();
  @Output() editAccount = new EventEmitter<StreamingAccountDTO>();
  @Output() replaceAccount = new EventEmitter<StreamingAccountDTO>();
  @Output() renewAccount = new EventEmitter<StreamingAccountDTO>();
  @Output() changePassword = new EventEmitter<StreamingAccountDTO>();
  @Output() deleteAccount = new EventEmitter<StreamingAccountDTO>();
  /** Cambió el estado de UNA cuenta (inactivar/reactivar): la página refresca solo esa fila */
  @Output() refreshAccounts = new EventEmitter<number>();
  /** Cambió búsqueda, filtros u orden → la página vuelve a pedir (siempre desde la página 1) */
  @Output() queryChange = new EventEmitter<AccountListQuery>();
  @Output() pageChange = new EventEmitter<number>();

  statusLoading = false;

  // ── Estado UI ─────────────────────────────────────────────────────────────
  menuOpen = false;
  menuAccount: StreamingAccountDTO | null = null;
  menuX = 0;
  menuY = 0;
  menuDirection: 'down' | 'up' = 'down';

  searchText = '';
  labelFilter: number | '' = '';
  /** Filtro de la cuenta: SELECCIÓN ÚNICA (volver a pulsar el chip lo quita) */
  accountFilter: '' | AccountFilter = '';
  profileAlertFilter: ProfileAlertFilter = '';
  copiedAccountId: number | null = null;

  private searchTimer: any;

  /** Chips de la cuenta, en una sola fila y de selección única (no se pueden combinar) */
  readonly accountChips: {
    value: AccountFilter;
    label: string;
    activeClass: string;
    title: string;
  }[] = [
    {
      value: 'ACTIVE',
      label: 'Activas',
      activeClass: 'badge-neutral',
      title: 'Activas y todavía no vencidas',
    },
    {
      value: 'TODAY',
      label: 'Vence hoy',
      activeClass: 'badge-warning',
      title: 'Activas que vencen hoy',
    },
    {
      value: '1_3_DAYS',
      label: '1-3 días',
      activeClass: 'badge-warning',
      title: 'Activas a las que les faltan de 1 a 3 días',
    },
    {
      value: 'EXPIRED',
      label: 'Vencidas',
      activeClass: 'badge-error',
      title: 'Ya vencieron (no incluye las inactivas)',
    },
    {
      value: 'INACTIVE',
      label: 'Inactivas',
      activeClass: 'badge-neutral',
      title: 'Pausadas a mano',
    },
  ];

  readonly skeletonRows = Array.from({ length: 10 }, (_, i) => i);

  ngOnDestroy() {
    clearTimeout(this.searchTimer);
  }

  // ── Menú ──────────────────────────────────────────────────────────────────

  toggleMenu(a: StreamingAccountDTO, ev: MouseEvent) {
    ev.stopPropagation();
    if (this.menuOpen && this.menuAccount?.id === a.id) {
      this.closeMenu();
      return;
    }
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const menuWidth = 192;
    const approxMenuHeight = 260;
    const padding = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let x = rect.right;
    if (x > vw - padding) x = vw - padding;
    if (x < menuWidth + padding) x = menuWidth + padding;
    const openUp = rect.bottom + approxMenuHeight > vh - padding;
    this.menuX = x;
    this.menuY = openUp ? rect.top : rect.bottom;
    this.menuDirection = openUp ? 'up' : 'down';
    this.menuAccount = a;
    this.menuOpen = true;
  }

  async toggleStatus(account: StreamingAccountDTO) {
    this.statusLoading = true;
    try {
      if (account.status === 'ACTIVE') {
        await this.api.inactivate(account.id);
      } else if (account.status === 'INACTIVE') {
        await this.api.reactivate(account.id);
      }
      this.refreshAccounts.emit(account.id);
    } catch (err) {
      this.toast.error(parseApiError(err));
    } finally {
      this.statusLoading = false;
      this.closeMenu();
    }
  }

  closeMenu() {
    this.menuOpen = false;
    this.menuAccount = null;
  }

  @HostListener('document:click')
  onDocClick() {
    this.closeMenu();
  }

  @HostListener('window:scroll')
  onScroll() {
    this.closeMenu();
  }

  @HostListener('window:resize')
  onResize() {
    this.closeMenu();
  }

  // ── Búsqueda, filtros, orden y páginas (todo lo resuelve el servidor) ─────

  /** Arma lo que se le pide al servidor y avisa a la página */
  private emitQuery() {
    this.queryChange.emit({
      search: this.searchText.trim() || undefined,
      account: this.accountFilter || undefined,
      profileAlert: this.profileAlertFilter || undefined,
      labelId: this.labelFilter || undefined,
    });
  }

  /** Escribe en el buscador: espera 350 ms sin teclear para pedir */
  onSearchInput() {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.emitQuery(), 350);
  }

  /** Enter busca al instante */
  searchNow() {
    clearTimeout(this.searchTimer);
    this.emitQuery();
  }

  clearSearch() {
    this.searchText = '';
    clearTimeout(this.searchTimer);
    this.emitQuery();
  }

  setLabelFilter(value: number | '') {
    this.labelFilter = value;
    this.emitQuery();
  }

  /** Un solo chip de cuenta a la vez; pulsar el activo vuelve a "todas" */
  setAccountFilter(value: AccountFilter) {
    this.accountFilter = this.accountFilter === value ? '' : value;
    this.emitQuery();
  }

  setProfileAlertFilter(value: ProfileAlertFilter) {
    this.profileAlertFilter = this.profileAlertFilter === value ? '' : value;
    this.emitQuery();
  }

  clearFilters() {
    this.searchText = '';
    this.accountFilter = '';
    this.profileAlertFilter = '';
    this.labelFilter = '';
    clearTimeout(this.searchTimer);
    this.emitQuery();
  }

  hasActiveFilters(): boolean {
    return !!(
      this.searchText ||
      this.accountFilter ||
      this.profileAlertFilter ||
      this.labelFilter
    );
  }

  goToPage(page: number) {
    if (page < 1 || page > this.totalPages || page === this.currentPage) return;
    this.pageChange.emit(page);
  }

  get rangeFrom() {
    return this.total === 0 ? 0 : (this.currentPage - 1) * this.pageSize + 1;
  }
  get rangeTo() {
    return Math.min(this.currentPage * this.pageSize, this.total);
  }

  // ── Helpers UI ────────────────────────────────────────────────────────────

  daysRemaining(cutoffDate?: string | null): number | null {
    if (!cutoffDate) return null;
    const cutoff = parseISODate(cutoffDate);
    if (!cutoff) return null;
    const today = parseISODate(todayISO())!;
    return Math.ceil(
      (cutoff.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
    );
  }

  usedProfilesText(a: StreamingAccountDTO): string {
    const total = a.profilesTotal ?? a.profiles?.length ?? 0;
    const sold = (a.profiles ?? []).filter((p) => p.status === 'SOLD').length;
    return `${sold}/${total}`;
  }

  trackAccount(_: number, a: StreamingAccountDTO): number {
    return a.id;
  }

  /**
   * Fecha de corte de la cuenta → texto y color del chip:
   *   más de 3 días "Queda 30d" · 1 a 3 días "Falta 3d" · hoy "Vence hoy" · pasada "Vencida 2d".
   * Una cuenta INACTIVA se muestra en gris (no se está vendiendo).
   */
  cutoffChip(a: StreamingAccountDTO): { label: string; badgeClass: string } {
    const days = this.daysRemaining(a.cutoffDate);
    if (days === null) return { label: '—', badgeClass: 'badge-ghost' };
    const label =
      days < 0
        ? `Vencida ${Math.abs(days)}d`
        : days === 0
          ? 'Vence hoy'
          : days <= 3
            ? `Falta ${days}d`
            : `Queda ${days}d`;
    if (a.status === 'INACTIVE') return { label, badgeClass: 'badge-ghost' };
    if (days < 0) return { label, badgeClass: 'badge-error opacity-60' };
    if (days === 0) return { label, badgeClass: 'badge-error' };
    if (days <= 3) return { label, badgeClass: 'badge-warning' };
    return { label, badgeClass: 'badge-success' };
  }

  // ── Dots ──────────────────────────────────────────────────────────────────

  profileDotClass(p: AccountProfileDTO): string {
    const sale = p.sales?.[0];
    return getProfileDotColor(
      p.status,
      sale?.status ?? null,
      sale?.cutoffDate ?? null,
      (p as any).label?.color ?? null,
    );
  }

  profileDotTooltip(p: AccountProfileDTO): string {
    if (p.status === 'AVAILABLE') return '';
    if (p.status === 'BLOCKED') return '';

    const sale = p.sales?.[0];
    if (!sale) return '';
    if (sale.status === 'PAUSED') return '';

    const cutoff = parseISODate(sale.cutoffDate);
    const today = parseISODate(todayISO())!;
    if (!cutoff) return '';

    const days = Math.ceil(
      (cutoff.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
    );

    if (days < 0) return `-${Math.abs(days)}d`;
    if (days === 0) return 'Hoy';
    return `${days}d`;
  }

  // ── Copy ──────────────────────────────────────────────────────────────────

  copyAccountInfo(a: StreamingAccountDTO): void {
    const text = `${a.email}\n${a.password}`;
    navigator.clipboard.writeText(text).catch(() => {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    });
    this.copiedAccountId = a.id;
    setTimeout(() => {
      if (this.copiedAccountId === a.id) this.copiedAccountId = null;
    }, 2000);
  }
}
